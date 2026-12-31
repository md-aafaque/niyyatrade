import {
  Injectable,
  Inject,
  Logger,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import Redis from 'ioredis';
import { FxService } from '../fx/fx.service';
import type { IMarketDataProvider } from './providers/market-data-provider.interface';
import type {
  MarketQuote,
  FinancialFundamentals,
  ChartCandle,
  SearchResult,
  MarketDepth,
} from './acl/market-data.schemas';
import { hasPricedLevels } from './acl/market-data.schemas';

const CACHE_TTLS = {
  QUOTE: 3,
  FUNDAMENTALS: 86400,
  // Without a sector (or with statement figures dropped for want of an FX
  // rate) the screens can't run. Retry soon: the gap is often a transient
  // upstream miss, and a day is too long to pin it.
  FUNDAMENTALS_INCOMPLETE: 600,
  // The frontend refetches candles once a minute, and the live quote ticks
  // the last bar in between.
  CANDLES: 60,
  SEARCH: 3600,
  FX: 3600,
} as const;

/**
 * How long the last good copy of slow-moving data is kept, to answer with
 * while the provider fails. Statements change quarterly and past candles not
 * at all, so a copy a few days old is still right. Quotes and order books
 * have no such copy: a trade must never execute on an old price.
 */
const LAST_GOOD_TTLS = {
  FUNDAMENTALS: 7 * 86400,
  CANDLES: 86400,
} as const;

const lastGoodKey = (key: string) => `${key}:last-good`;

/** Figures from the company's statements, in its reporting currency. */
const STATEMENT_FIELDS = [
  'totalDebt',
  'totalAssets',
  'cashAndEquivalents',
  'interestIncome',
  'totalRevenue',
] as const;

@Injectable()
export class MarketDataService {
  private readonly logger = new Logger(MarketDataService.name);

  /** Upstream calls under way, by cache key, shared by concurrent requests. */
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    @Inject('MARKET_DATA_PROVIDER')
    private readonly provider: IMarketDataProvider,
    @Inject('REDIS_CLIENT')
    private readonly redis: Redis,
    private readonly fx: FxService,
  ) {}

  // Bump the version when provider output changes meaning, so stale entries
  // (fundamentals live 24 h) are not served after a deploy.
  private cacheKey(type: string, ...parts: string[]): string {
    // v3: incomplete fundamentals are no longer cached for a day.
    // v4: statement figures are converted to the trading currency.
    return `md:v4:${type}:${parts.join(':')}`;
  }

  /**
   * Runs `load` once for concurrent requests with the same key, so a hundred
   * visitors opening AAPL at the same moment cost the provider one call. It
   * covers requests that arrive while the call is under way, on this
   * instance; the Redis cache covers the ones that come after.
   */
  private coalesce<T>(key: string, load: () => Promise<T>): Promise<T> {
    const pending = this.inFlight.get(key);
    if (pending) return pending as Promise<T>;
    const call = load().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, call);
    return call;
  }

  /**
   * After a provider error: the last good copy if one is kept (logged, so a
   * long outage still shows), otherwise the error as an HTTP error.
   */
  private async lastGoodOrThrow<T>(
    key: string,
    err: unknown,
    context: string,
  ): Promise<T> {
    const lastGood = await this.cacheGet<T>(lastGoodKey(key));
    if (lastGood) {
      this.logger.warn(
        `${context} failed (${(err as Error).message}); serving the last good copy`,
      );
      return lastGood;
    }
    if (err instanceof HttpException) throw err;
    this.mapProviderError(err, context);
  }

  /**
   * Some companies report in another currency than their shares trade in:
   * Infosys trades in INR and reports in USD, Shell trades in pence and
   * reports in USD, TSMC's ADR trades in USD and reports in TWD. Market cap
   * is in the trading currency, so the statement figures are converted to
   * it; otherwise debt / market cap divides dollars by rupees. Without a
   * rate the statement figures are dropped, so the screens report missing
   * data instead of a wrong ratio.
   */
  private async inTradingCurrency(f: FinancialFundamentals): Promise<{
    fundamentals: FinancialFundamentals;
    ratesMissing: boolean;
  }> {
    const from = f.reportingCurrency?.toUpperCase();
    const to = f.currency.toUpperCase();
    if (!from || from === to) return { fundamentals: f, ratesMissing: false };

    let rate: number;
    try {
      rate = await this.fx.getRate(from, to);
    } catch (err) {
      this.logger.warn(
        `${f.ticker} reports in ${from} and trades in ${to}, with no ${from}/${to} rate (${(err as Error).message}); its statement figures are dropped`,
      );
      const dropped = { ...f };
      for (const field of STATEMENT_FIELDS) dropped[field] = null;
      return { fundamentals: dropped, ratesMissing: true };
    }

    const converted = { ...f };
    for (const field of STATEMENT_FIELDS) {
      const value = f[field];
      converted[field] = value == null ? null : Math.round(value * rate);
    }
    return { fundamentals: converted, ratesMissing: false };
  }

  private async cacheGet<T>(key: string): Promise<T | null> {
    try {
      const cached = await this.redis.get(key);
      return cached ? (JSON.parse(cached) as T) : null;
    } catch (err) {
      this.logger.warn(
        `Redis get failed for key ${key}: ${(err as Error).message}`,
      );
      return null;
    }
  }

  private async cacheSet(
    key: string,
    ttl: number,
    data: unknown,
  ): Promise<void> {
    try {
      await this.redis.setex(key, ttl, JSON.stringify(data));
    } catch (err) {
      this.logger.warn(
        `Redis set failed for key ${key}: ${(err as Error).message}`,
      );
    }
  }

  private mapProviderError(err: unknown, context: string): never {
    const e = err as Error & { statusCode?: number };
    const status = e.statusCode ?? 502;
    this.logger.warn(`${context}: ${e.message}`);
    if (status === 402 || status === 403) {
      throw new HttpException(
        `Data not available for this symbol on the current plan`,
        HttpStatus.BAD_REQUEST,
      );
    }
    throw new HttpException(
      `Market data provider error: ${e.message}`,
      status >= 400 && status < 600 ? status : HttpStatus.BAD_GATEWAY,
    );
  }

  async getQuote(ticker: string): Promise<MarketQuote> {
    const key = this.cacheKey('quote', ticker.toUpperCase());

    const cached = await this.cacheGet<MarketQuote>(key);
    if (cached) return cached;

    return this.coalesce(key, async (): Promise<MarketQuote> => {
      try {
        const quote = await this.provider.getQuote(ticker);
        await this.cacheSet(key, CACHE_TTLS.QUOTE, quote);
        return quote;
      } catch (err) {
        if (err instanceof HttpException) throw err;
        this.mapProviderError(err, `getQuote(${ticker})`);
      }
    });
  }

  async getFundamentals(ticker: string): Promise<FinancialFundamentals> {
    const key = this.cacheKey('fundamentals', ticker.toUpperCase());

    const cached = await this.cacheGet<FinancialFundamentals>(key);
    if (cached) return cached;

    return this.coalesce(key, async (): Promise<FinancialFundamentals> => {
      let fetched: {
        fundamentals: FinancialFundamentals;
        ratesMissing: boolean;
      };
      try {
        fetched = await this.inTradingCurrency(
          await this.provider.getFundamentals(ticker),
        );
      } catch (err) {
        return this.lastGoodOrThrow(key, err, `getFundamentals(${ticker})`);
      }

      const { fundamentals, ratesMissing } = fetched;
      if (fundamentals.sector && !ratesMissing) {
        await this.cacheSet(key, CACHE_TTLS.FUNDAMENTALS, fundamentals);
        await this.cacheSet(
          lastGoodKey(key),
          LAST_GOOD_TTLS.FUNDAMENTALS,
          fundamentals,
        );
        return fundamentals;
      }

      // Incomplete (no sector, or figures dropped for want of an FX rate):
      // the screens can't run on it, so answer with the last complete copy
      // if there is one. Either way, look upstream again in 10 minutes.
      const lastGood = await this.cacheGet<FinancialFundamentals>(
        lastGoodKey(key),
      );
      if (lastGood) {
        this.logger.warn(
          `getFundamentals(${ticker}) came back incomplete; serving the last complete copy`,
        );
      }
      const answer = lastGood ?? fundamentals;
      await this.cacheSet(key, CACHE_TTLS.FUNDAMENTALS_INCOMPLETE, answer);
      return answer;
    });
  }

  async getCandles(
    ticker: string,
    resolution: string,
    from?: number,
    to?: number,
    interval?: string,
  ): Promise<ChartCandle[]> {
    const fromTo =
      from != null || to != null ? `:${from ?? ''}:${to ?? ''}` : '';
    const intervalPart = interval ? `:${interval}` : '';
    const key = this.cacheKey(
      'candles',
      ticker.toUpperCase(),
      resolution + intervalPart + fromTo,
    );

    const cached = await this.cacheGet<ChartCandle[]>(key);
    if (cached) return cached;

    return this.coalesce(key, async (): Promise<ChartCandle[]> => {
      try {
        const candles = await this.provider.getCandles(
          ticker,
          resolution,
          from,
          to,
          interval,
        );
        await this.cacheSet(key, CACHE_TTLS.CANDLES, candles);
        if (candles.length > 0) {
          await this.cacheSet(
            lastGoodKey(key),
            LAST_GOOD_TTLS.CANDLES,
            candles,
          );
        }
        return candles;
      } catch (err) {
        return this.lastGoodOrThrow(key, err, `getCandles(${ticker})`);
      }
    });
  }

  async search(query: string): Promise<SearchResult[]> {
    const key = this.cacheKey('search', query.toUpperCase());

    const cached = await this.cacheGet<SearchResult[]>(key);
    if (cached) return cached;

    return this.coalesce(key, async (): Promise<SearchResult[]> => {
      try {
        const results = await this.provider.search(query);
        await this.cacheSet(key, CACHE_TTLS.SEARCH, results);
        return results;
      } catch (err) {
        if (err instanceof HttpException) throw err;
        this.mapProviderError(err, `search(${query})`);
      }
    });
  }

  async getDepth(ticker: string): Promise<MarketDepth | null> {
    const key = this.cacheKey('depth', ticker.toUpperCase());

    const cached = await this.cacheGet<MarketDepth>(key);
    if (cached) return cached;

    return this.coalesce(key, async (): Promise<MarketDepth | null> => {
      try {
        const depth = await this.provider.getDepth(ticker);
        if (depth && hasPricedLevels(depth)) {
          await this.cacheSet(key, 3, depth);
          return depth;
        }
        // No real book (none sent, or only zero-priced levels): model one
        // from the quote, flagged isSynthetic so the UI labels it indicative.
        const quote = await this.getQuote(ticker);
        const price = quote.priceCents / 100;
        const spread = price * 0.002;
        const buy = Array.from({ length: 5 }, (_, i) => ({
          price:
            Math.round((price - spread / 2 - i * price * 0.001) * 100) / 100,
          quantity: Math.floor(5000 + Math.random() * 20000),
          orders: Math.floor(5 + Math.random() * 45),
        }));
        const sell = Array.from({ length: 5 }, (_, i) => ({
          price:
            Math.round((price + spread / 2 + i * price * 0.001) * 100) / 100,
          quantity: Math.floor(5000 + Math.random() * 20000),
          orders: Math.floor(5 + Math.random() * 45),
        }));
        const synthetic: MarketDepth = {
          ticker: ticker.toUpperCase(),
          buy,
          sell,
          totalBuyQuantity: buy.reduce((s, l) => s + l.quantity, 0),
          totalSellQuantity: sell.reduce((s, l) => s + l.quantity, 0),
          timestamp: new Date().toISOString(),
          isSynthetic: true,
        };
        await this.cacheSet(key, 3, synthetic);
        return synthetic;
      } catch (err) {
        this.logger.warn(
          `getDepth failed for ${ticker}: ${(err as Error).message}`,
        );
        return null;
      }
    });
  }

  async getQuotesBatch(tickers: string[]): Promise<MarketQuote[]> {
    const normalized = [...new Set(tickers.map((t) => t.toUpperCase()))].slice(
      0,
      50,
    );
    if (normalized.length === 0) return [];
    const cacheKey = this.cacheKey('quotes-batch', normalized.sort().join(','));
    const cached = await this.cacheGet<MarketQuote[]>(cacheKey);
    if (cached) return cached;

    return this.coalesce(cacheKey, async (): Promise<MarketQuote[]> => {
      // Bulkhead: at most 8 concurrent quote fetches so one big batch
      // cannot saturate the event loop / upstream provider.
      const CONCURRENCY = 8;
      const quotes: MarketQuote[] = [];
      for (let i = 0; i < normalized.length; i += CONCURRENCY) {
        const chunk = normalized.slice(i, i + CONCURRENCY);
        const results = await Promise.allSettled(
          chunk.map((t) => this.getQuote(t)),
        );
        for (const r of results) {
          if (r.status === 'fulfilled') quotes.push(r.value);
          else
            this.logger.warn(
              `batch quote failed: ${(r.reason as Error)?.message ?? r.reason}`,
            );
        }
      }
      if (quotes.length > 0) await this.cacheSet(cacheKey, 15, quotes);
      return quotes;
    });
  }

  async getFxRate(
    from: string,
    to: string,
  ): Promise<{ from: string; to: string; rate: number; timestamp: string }> {
    const fromUpper = from.toUpperCase();
    const toUpper = to.toUpperCase();

    if (fromUpper === toUpper) {
      return {
        from: fromUpper,
        to: toUpper,
        rate: 1,
        timestamp: new Date().toISOString(),
      };
    }

    const key = this.cacheKey('fx', fromUpper, toUpper);

    const cached = await this.cacheGet<{
      from: string;
      to: string;
      rate: number;
      timestamp: string;
    }>(key);
    if (cached) return cached;

    return this.coalesce(key, async () => {
      try {
        const pair = `${fromUpper}${toUpper}=X`;
        const quote = await this.provider.getQuote(pair);
        const rate = quote.priceCents / 100;

        const result = {
          from: fromUpper,
          to: toUpper,
          rate,
          timestamp: new Date().toISOString(),
        };
        await this.cacheSet(key, CACHE_TTLS.FX, result);
        return result;
      } catch (err) {
        this.logger.warn(
          `FX rate fetch failed for ${fromUpper}/${toUpper}: ${(err as Error).message}`,
        );
        throw new HttpException(
          `FX rate not available for ${fromUpper}/${toUpper}`,
          HttpStatus.BAD_GATEWAY,
        );
      }
    });
  }
}
