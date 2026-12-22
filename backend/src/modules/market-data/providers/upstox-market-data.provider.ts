import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { IMarketDataProvider } from './market-data-provider.interface';
import type {
  MarketQuote,
  FinancialFundamentals,
  ChartCandle,
  SearchResult,
  MarketDepth,
} from '../acl/market-data.schemas';
import {
  MarketQuoteSchema,
  MarketDepthSchema,
} from '../acl/market-data.schemas';

interface UpstoxInstrument {
  instrument_key: string;
  trading_symbol: string;
  name: string;
  isin: string;
  exchange: string;
  segment: string;
}

@Injectable()
export class UpstoxMarketDataProvider implements IMarketDataProvider {
  private readonly logger = new Logger(UpstoxMarketDataProvider.name);
  private readonly baseUrl = 'https://api.upstox.com/v2';
  private accessToken: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly redis: Redis,
  ) {
    this.accessToken = this.configService.get<string>(
      'UPSTOX_ACCESS_TOKEN',
      '',
    );
  }

  private get authHeaders() {
    return {
      Authorization: `Bearer ${this.accessToken}`,
      Accept: 'application/json',
    };
  }

  private static readonly FETCH_TIMEOUT_MS = 10_000;

  private async fetch<T>(path: string): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const res = await fetch(url, {
      headers: this.authHeaders,
      signal: AbortSignal.timeout(UpstoxMarketDataProvider.FETCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      this.logger.error(
        `Upstox ${res.status} for ${path} — ${body.slice(0, 300)}`,
      );
      const err = new Error(
        `Upstox API error: ${res.status} ${res.statusText}`,
      ) as Error & { statusCode: number };
      err.statusCode = res.status;
      throw err;
    }

    const json = (await res.json()) as {
      status: string;
      data: T;
      errors?: unknown[];
    };
    if (json.status !== 'success') {
      const err = new Error(
        `Upstox API error: ${JSON.stringify(json.errors ?? json)}`,
      ) as Error & { statusCode: number };
      err.statusCode = 400;
      throw err;
    }

    return json.data;
  }

  stripExchangeSuffix(ticker: string): string {
    return ticker.replace(/\.(NS|BO|NSE|BSE)$/i, '');
  }

  isNSE(ticker: string): boolean {
    return /\.(NS|NSE)$/i.test(ticker);
  }

  isBSE(ticker: string): boolean {
    return /\.(BO|BSE)$/i.test(ticker);
  }

  private mapMarketStatus():
    'OPEN' | 'CLOSED' | 'PRE_MARKET' | 'POST_MARKET' | 'UNKNOWN' {
    const now = new Date();
    const istMs = now.getTime() + 19_800_000;
    const ist = new Date(istMs);
    const day = ist.getUTCDay();
    if (day === 0 || day === 6) return 'CLOSED';
    const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
    if (minutes < 540) return 'CLOSED';
    if (minutes < 555) return 'PRE_MARKET';
    if (minutes <= 930) return 'OPEN';
    return 'CLOSED';
  }

  private cacheKey(type: string, ...parts: string[]): string {
    // v2: instruments are exact symbol matches, keyed by exchange.
    return `upstox:v2:${type}:${parts.join(':')}`;
  }

  /**
   * Upstox lists NSE and BSE instruments only, and its search is fuzzy: asked
   * for a US symbol such as AAPL it returns some Indian company. So other
   * tickers are refused before any request, and only an exact symbol match
   * counts (the first hit can be another company). Either error moves the
   * provider chain on, instead of serving another company's price.
   */
  async resolveInstrumentKey(ticker: string): Promise<UpstoxInstrument> {
    if (!this.isNSE(ticker) && !this.isBSE(ticker)) {
      throw new Error(
        `Upstox lists NSE and BSE instruments only, not ${ticker}`,
      );
    }
    const symbol = this.stripExchangeSuffix(ticker.toUpperCase());
    const exchange = this.isBSE(ticker) ? 'BSE' : 'NSE';
    const cacheKey = this.cacheKey('instrument', exchange, symbol);

    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached) as UpstoxInstrument;

    const data = await this.fetch<UpstoxInstrument[]>(
      `/instruments/search?query=${symbol}&exchanges=${exchange}&segments=EQ`,
    );

    const exact = (data ?? []).find(
      (i) => i.trading_symbol.toUpperCase() === symbol,
    );
    if (!exact) {
      throw new Error(`No Upstox instrument named ${symbol} on ${exchange}`);
    }

    await this.redis.setex(cacheKey, 86400 * 30, JSON.stringify(exact));
    return exact;
  }

  async getQuote(ticker: string): Promise<MarketQuote> {
    const instrument = await this.resolveInstrumentKey(ticker);
    const data = await this.fetch<Record<string, Record<string, unknown>>>(
      `/market-quote/quotes?instrument_key=${instrument.instrument_key}`,
    );

    const quoteKey = `${instrument.segment}:${instrument.trading_symbol}`;
    const quoteData = data[quoteKey] ?? data[instrument.instrument_key];

    if (!quoteData) {
      throw new Error(`No quote data for ${ticker}`);
    }

    const lastPrice = Number(quoteData.last_price ?? 0);
    const netChange = Number(quoteData.net_change ?? 0);
    const prevClose = lastPrice - netChange;
    const changePercent = prevClose > 0 ? (netChange / prevClose) * 100 : 0;

    return MarketQuoteSchema.parse({
      ticker: ticker.toUpperCase(),
      priceCents: Math.round(lastPrice * 100),
      changePercent: Math.round(changePercent * 100) / 100,
      timestamp: new Date().toISOString(),
      currency: 'INR',
      marketStatus: this.mapMarketStatus(),
    });
  }

  async getDepth(ticker: string): Promise<MarketDepth | null> {
    try {
      const instrument = await this.resolveInstrumentKey(ticker);
      const data = await this.fetch<Record<string, Record<string, unknown>>>(
        `/market-quote/quotes?instrument_key=${instrument.instrument_key}`,
      );

      const quoteKey = `${instrument.segment}:${instrument.trading_symbol}`;
      const quoteData = data[quoteKey] ?? data[instrument.instrument_key];
      if (!quoteData) return null;

      const depth = quoteData.depth as
        | {
            buy?: Array<{ price: number; quantity: number; orders: number }>;
            sell?: Array<{ price: number; quantity: number; orders: number }>;
          }
        | undefined;

      if (!depth?.buy || !depth?.sell) return null;

      return MarketDepthSchema.parse({
        ticker: ticker.toUpperCase(),
        buy: depth.buy.map((l) => ({
          price: Math.round(l.price * 100) / 100,
          quantity: l.quantity,
          orders: l.orders,
        })),
        sell: depth.sell.map((l) => ({
          price: Math.round(l.price * 100) / 100,
          quantity: l.quantity,
          orders: l.orders,
        })),
        totalBuyQuantity: Number(quoteData.total_buy_quantity ?? 0),
        totalSellQuantity: Number(quoteData.total_sell_quantity ?? 0),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      this.logger.warn(
        `getDepth failed for ${ticker}: ${(err as Error).message}`,
      );
      return null;
    }
  }

  getFundamentals(_ticker: string): Promise<FinancialFundamentals> {
    return Promise.reject(
      new Error(
        'Upstox free tier does not support fundamentals — use FMP provider',
      ),
    );
  }

  async getCandles(
    ticker: string,
    _resolution: string,
    from?: number,
    to?: number,
    _interval?: string,
  ): Promise<ChartCandle[]> {
    const instrument = await this.resolveInstrumentKey(ticker);
    const toDate = to
      ? new Date(to * 1000).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0];
    const fromDate = from
      ? new Date(from * 1000).toISOString().split('T')[0]
      : new Date(Date.now() - 365 * 86400000).toISOString().split('T')[0];

    const data = await this.fetch<{ candles: (string | number)[][] }>(
      `/historical-candle/${instrument.instrument_key}/day/${toDate}/${fromDate}`,
    );

    return (data.candles ?? []).map((candle) => {
      const timestamp = Math.floor(new Date(candle[0]).getTime() / 1000);
      return [
        timestamp,
        Math.round(Number(candle[1]) * 100),
        Math.round(Number(candle[2]) * 100),
        Math.round(Number(candle[3]) * 100),
        Math.round(Number(candle[4]) * 100),
        Number(candle[5] ?? 0),
      ] as ChartCandle;
    });
  }

  async search(query: string): Promise<SearchResult[]> {
    const data = await this.fetch<UpstoxInstrument[]>(
      `/instruments/search?query=${encodeURIComponent(query)}&exchanges=NSE,BSE&segments=EQ`,
    );

    return (data ?? []).map((item) => {
      const suffix = item.exchange === 'BSE' ? '.BO' : '.NS';
      return {
        ticker: `${item.trading_symbol}${suffix}`,
        name: item.name ?? item.trading_symbol,
        sector: null,
        exchange: item.exchange ?? null,
        currency: 'INR',
      };
    });
  }
}
