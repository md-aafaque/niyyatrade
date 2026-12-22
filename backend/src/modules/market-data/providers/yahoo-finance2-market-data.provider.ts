import { Injectable, Logger } from '@nestjs/common';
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
  FinancialFundamentalsSchema,
} from '../acl/market-data.schemas';
import YahooFinance from 'yahoo-finance2';

const SECTOR_MAP: Record<string, string> = {
  Technology: 'Technology',
  'Financial Services': 'Financials',
  'Consumer Cyclical': 'Consumer Cyclical',
  'Consumer Defensive': 'Consumer Defensive',
  'Communication Services': 'Communication Services',
  Industrials: 'Industrials',
  'Basic Materials': 'Basic Materials',
  'Real Estate': 'Real Estate',
  Utilities: 'Utilities',
  Energy: 'Energy',
  Healthcare: 'Healthcare',
};

type MarketStatus = MarketQuote['marketStatus'];

interface YfQuoteShape {
  symbol?: string;
  regularMarketPrice?: number | null;
  regularMarketChangePercent?: number | null;
  regularMarketVolume?: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  currency?: string;
  marketState?: string;
}

interface YfQuoteSummaryShape {
  financialData?: Record<string, number | null>;
  summaryDetail?: Record<string, number | null>;
  defaultKeyStatistics?: Record<string, number | null>;
  assetProfile?: { sector?: string; industry?: string };
}

type Instant = Date | string | number;

interface TradingWindow {
  start: Instant;
  end: Instant;
}

interface YfChartMeta {
  symbol?: string;
  currency?: string;
  regularMarketPrice?: number | null;
  regularMarketChangePercent?: number | null;
  regularMarketTime?: Instant | null;
  regularMarketVolume?: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  currentTradingPeriod?: {
    pre?: TradingWindow;
    regular?: TradingWindow;
    post?: TradingWindow;
  };
}

interface YfSearchQuote {
  symbol?: string;
  sector?: string;
  industry?: string;
}

/**
 * Yahoo's raw time-series answer, as far as the currency lookup reads it:
 * each result holds its points under the key named in meta.type.
 */
interface YfTimeSeriesBody {
  timeseries?: {
    result?: Array<{ meta?: { type?: string[] } } & Record<string, unknown>>;
  };
}

interface YfTimeSeriesPoint {
  asOfDate?: string;
  currencyCode?: string;
}

const TIMESERIES_URL =
  'https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries';

/** Fundamentals before schema validation (sector is still a free string). */
interface FundamentalsDraft {
  ticker: string;
  marketCap: number | null;
  totalAssets: number | null;
  totalDebt: number | null;
  cashAndEquivalents: number | null;
  interestIncome: number | null;
  totalRevenue: number | null;
  sector: string | null;
  industry: string | null;
  peRatio: number | null;
  dividendYield: number | null;
  volume: number | null;
  week52High: number | null;
  week52Low: number | null;
  currency: string;
  reportingCurrency: string | null;
}

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const toMs = (value: Instant): number => new Date(value).getTime();

/**
 * Yahoo Finance via yahoo-finance2.
 *
 * Yahoo's quote and quoteSummary endpoints need a session "crumb", and the
 * crumb endpoint answers 429 to many cloud IPs (it does on Render). chart,
 * search and fundamentalsTimeSeries need no crumb, so when the crumb is
 * refused this provider serves the same data from those endpoints, and stops
 * asking for a crumb for a while instead of retrying it on every request.
 */
@Injectable()
export class YahooFinance2MarketDataProvider implements IMarketDataProvider {
  private readonly logger = new Logger(YahooFinance2MarketDataProvider.name);
  private readonly yf: InstanceType<typeof YahooFinance>;
  private crumbBlockedUntil = 0;

  constructor() {
    this.yf = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
  }

  private static readonly FETCH_TIMEOUT_MS = 10_000;
  /** How long to stay on crumb-free endpoints after Yahoo refuses a crumb. */
  static readonly CRUMB_BACKOFF_MS = 15 * 60_000;

  /**
   * Yahoo's client library does not expose a fetch timeout — enforce one here
   * so a hanging upstream call cannot stall order placement or the order watcher.
   */
  private call<T>(promise: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Yahoo Finance request timed out')),
        YahooFinance2MarketDataProvider.FETCH_TIMEOUT_MS,
      );
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  private isCrumbError(err: unknown): boolean {
    const message = err instanceof Error ? err.message : String(err);
    return /crumb|cookie|429|too many requests/i.test(message);
  }

  /**
   * Runs a crumb-based request. Resolves to null when the crumb is (or just
   * got) refused, meaning "use the crumb-free path"; other errors propagate
   * so the next provider in the chain can take over as before.
   */
  private async withCrumb<T>(run: () => Promise<T>): Promise<T | null> {
    if (Date.now() < this.crumbBlockedUntil) return null;
    try {
      return await run();
    } catch (err) {
      if (!this.isCrumbError(err)) throw err;
      this.crumbBlockedUntil =
        Date.now() + YahooFinance2MarketDataProvider.CRUMB_BACKOFF_MS;
      this.logger.warn(
        `Yahoo refused a crumb (${(err as Error).message}); using crumb-free endpoints for ${YahooFinance2MarketDataProvider.CRUMB_BACKOFF_MS / 60_000} min`,
      );
      return null;
    }
  }

  private normalizeSector(raw: string | undefined | null): string | null {
    if (!raw) return null;
    return SECTOR_MAP[raw] ?? 'Other';
  }

  /**
   * Yahoo search writes "Beverages—Brewers"; quoteSummary, and the framework
   * rule lists, write "Beverages - Brewers".
   */
  private normalizeIndustry(raw: string | undefined | null): string | null {
    if (!raw) return null;
    return raw.replace(/\s*[\u2013\u2014]\s*/g, ' - ').trim();
  }

  private deriveCurrencyFromTicker(ticker: string): string {
    if (/\.(NS|BO|NSE|BSE)$/i.test(ticker)) return 'INR';
    if (/\.(L|LN)$/i.test(ticker)) return 'GBP';
    if (/\.(DE|F)$/i.test(ticker)) return 'EUR';
    if (/\.(T)$/i.test(ticker)) return 'JPY';
    if (/\.(TO)$/i.test(ticker)) return 'CAD';
    if (/\.(AX)$/i.test(ticker)) return 'AUD';
    if (/\.(HK)$/i.test(ticker)) return 'HKD';
    if (/\.(SI)$/i.test(ticker)) return 'SGD';
    return 'USD';
  }

  /**
   * LSE prices usually arrive in GBp (pence). The case matters: "GBP" is a
   * price in pounds, which some LSE instruments quote in.
   */
  private isPence(currency: string | undefined): boolean {
    return currency === 'GBp' || currency?.toUpperCase() === 'GBX';
  }

  private fromPence(value: number | null, pence: boolean): number | null {
    return value != null && pence ? value / 100 : value;
  }

  /** quoteSummary's financialData names the statements' currency. */
  private financialCurrency(
    financialData: YfQuoteSummaryShape['financialData'],
  ): string | null {
    const code = (financialData as { financialCurrency?: unknown } | undefined)
      ?.financialCurrency;
    return typeof code === 'string' && code ? code.toUpperCase() : null;
  }

  /**
   * The currency of a company's statements, from Yahoo's time series (no
   * crumb needed). yahoo-finance2 drops this field from its results, so this
   * reads one series raw. Null when the lookup fails: the figures are then
   * taken to be in the trading currency, as before.
   */
  private async reportingCurrency(ticker: string): Promise<string | null> {
    const now = Math.floor(Date.now() / 1000);
    const url =
      `${TIMESERIES_URL}/${encodeURIComponent(ticker)}` +
      `?type=quarterlyTotalAssets,quarterlyTotalRevenue` +
      `&period1=${now - 400 * 86400}&period2=${now}`;
    try {
      const res = await this.call(
        fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
        }),
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await this.call(res.json())) as YfTimeSeriesBody;
      let latest: YfTimeSeriesPoint | undefined;
      for (const series of body.timeseries?.result ?? []) {
        const type = series.meta?.type?.[0];
        const points = type ? series[type] : undefined;
        if (!Array.isArray(points)) continue;
        for (const point of points as Array<YfTimeSeriesPoint | null>) {
          if (!point?.currencyCode) continue;
          if (!latest || (point.asOfDate ?? '') > (latest.asOfDate ?? '')) {
            latest = point;
          }
        }
      }
      return latest?.currencyCode?.toUpperCase() ?? null;
    } catch (err) {
      this.logger.warn(
        `reporting currency lookup failed for ${ticker}: ${(err as Error).message}`,
      );
      return null;
    }
  }

  private mapMarketState(state: string | undefined): MarketStatus {
    switch (state) {
      case 'REGULAR':
        return 'OPEN';
      case 'PRE':
        return 'PRE_MARKET';
      case 'POST':
        return 'POST_MARKET';
      case 'PREPRE':
      case 'POSTPOST':
      case 'CLOSED':
        return 'CLOSED';
      default:
        return 'UNKNOWN';
    }
  }

  /**
   * chart() carries no marketState, so derive it from the session windows.
   * A holiday still has a regular window, so it only counts as OPEN once a
   * trade has printed inside that window.
   */
  private marketStatusFromChart(meta: YfChartMeta): MarketStatus {
    const period = meta.currentTradingPeriod;
    if (!period?.regular) return 'UNKNOWN';
    const now = Date.now();
    const within = (w?: TradingWindow) =>
      !!w && now >= toMs(w.start) && now < toMs(w.end);
    if (within(period.regular)) {
      const lastTrade =
        meta.regularMarketTime != null ? toMs(meta.regularMarketTime) : NaN;
      return lastTrade >= toMs(period.regular.start) ? 'OPEN' : 'CLOSED';
    }
    if (within(period.pre)) return 'PRE_MARKET';
    if (within(period.post)) return 'POST_MARKET';
    return 'CLOSED';
  }

  private readonly INTERVAL_MAP: Record<string, string> = {
    '1m': '1m',
    '5m': '5m',
    '15m': '15m',
    '30m': '30m',
    '1h': '60m',
    '1d': '1d',
    '1wk': '1wk',
    '1M': '1mo',
  };

  private period1FromResolution(resolution: string): Date {
    const now = new Date();
    switch (resolution) {
      case '1D':
        return new Date(now.getTime() - 1 * 86400000);
      case '1W':
        return new Date(now.getTime() - 7 * 86400000);
      case '1M':
        return new Date(now.getTime() - 30 * 86400000);
      case '1Y':
        return new Date(now.getTime() - 365 * 86400000);
      case 'ALL':
        return new Date('1970-01-01');
      default:
        return new Date(now.getTime() - 30 * 86400000);
    }
  }

  private mapResolution(resolution: string): {
    interval: string;
    period1: Date;
  } {
    return {
      interval: this.defaultInterval(resolution),
      period1: this.period1FromResolution(resolution),
    };
  }

  private defaultInterval(resolution: string): string {
    switch (resolution) {
      case '1D':
        return '5m';
      case '1W':
        return '15m';
      case '1M':
        return '1d';
      case '1Y':
        return '1d';
      case 'ALL':
        return '1wk';
      default:
        return '1d';
    }
  }

  async getQuote(ticker: string): Promise<MarketQuote> {
    const viaQuoteApi = await this.withCrumb(() =>
      this.quoteFromQuoteApi(ticker),
    );
    return viaQuoteApi ?? this.quoteFromChart(ticker);
  }

  private async quoteFromQuoteApi(ticker: string): Promise<MarketQuote> {
    const quote = (await this.call(
      this.yf.quote(ticker),
    )) as unknown as YfQuoteShape;

    if (!quote.regularMarketPrice) {
      throw new Error(`No quote data for ${ticker}`);
    }
    return this.buildQuote(ticker, {
      symbol: quote.symbol,
      price: quote.regularMarketPrice,
      changePercent: quote.regularMarketChangePercent,
      currency: quote.currency,
      marketStatus: this.mapMarketState(quote.marketState),
    });
  }

  private async quoteFromChart(ticker: string): Promise<MarketQuote> {
    const meta = await this.chartMeta(ticker);
    if (!meta.regularMarketPrice) {
      throw new Error(`No quote data for ${ticker}`);
    }
    return this.buildQuote(ticker, {
      symbol: meta.symbol,
      price: meta.regularMarketPrice,
      changePercent: meta.regularMarketChangePercent,
      currency: meta.currency,
      marketStatus: this.marketStatusFromChart(meta),
    });
  }

  private buildQuote(
    ticker: string,
    q: {
      symbol?: string;
      price: number;
      changePercent?: number | null;
      currency?: string;
      marketStatus: MarketStatus;
    },
  ): MarketQuote {
    // LSE quotes arrive in GBp (pence): 1 penny == 1 "cent" of a pound, so
    // priceCents is the raw price and the label normalizes to GBP. Without
    // this, LSE prices display 100x and the GBp code crashes Intl formatters.
    const rawCurrency = q.currency ?? 'USD';
    const isPence = this.isPence(rawCurrency);
    return MarketQuoteSchema.parse({
      ticker: q.symbol?.toUpperCase() ?? ticker.toUpperCase(),
      priceCents: isPence ? Math.round(q.price) : Math.round(q.price * 100),
      changePercent: Math.round((q.changePercent ?? 0) * 100) / 100,
      timestamp: new Date().toISOString(),
      currency: isPence ? 'GBP' : rawCurrency,
      marketStatus: q.marketStatus,
    });
  }

  /** Price, session windows and 52-week range, without a crumb. */
  private async chartMeta(ticker: string): Promise<YfChartMeta> {
    const result = await this.call(
      this.yf.chart(ticker, {
        period1: new Date(Date.now() - 7 * 86400000),
        interval: '1d',
      }),
    );
    return (result as unknown as { meta?: YfChartMeta }).meta ?? {};
  }

  /** Sector and industry for one symbol from Yahoo search, without a crumb. */
  private async searchProfile(ticker: string): Promise<YfSearchQuote | null> {
    try {
      const result = await this.call(
        this.yf.search(ticker, { quotesCount: 6, newsCount: 0 }),
      );
      const quotes = (result as unknown as { quotes?: YfSearchQuote[] }).quotes;
      return (
        (quotes ?? []).find(
          (q) => q.symbol?.toUpperCase() === ticker.toUpperCase(),
        ) ?? null
      );
    } catch (err) {
      this.logger.warn(
        `search failed for ${ticker}: ${(err as Error).message}`,
      );
      return null;
    }
  }

  async getFundamentals(ticker: string): Promise<FinancialFundamentals> {
    const viaQuoteSummary = await this.withCrumb(() =>
      this.fundamentalsFromQuoteSummary(ticker),
    );
    return viaQuoteSummary ?? this.fundamentalsWithoutCrumb(ticker);
  }

  private async fundamentalsFromQuoteSummary(
    ticker: string,
  ): Promise<FinancialFundamentals> {
    const [quoteSummaryRaw, quoteRaw] = await Promise.all([
      this.call(
        this.yf.quoteSummary(ticker, {
          modules: [
            'financialData',
            'summaryDetail',
            'defaultKeyStatistics',
            'assetProfile',
          ],
        }),
      ),
      this.call(this.yf.quote(ticker)),
    ]);
    const quoteSummary = quoteSummaryRaw as unknown as YfQuoteSummaryShape;
    const quote = quoteRaw as unknown as YfQuoteShape;

    const financialData = quoteSummary.financialData;
    const summaryDetail = quoteSummary.summaryDetail;
    const keyStats = quoteSummary.defaultKeyStatistics;
    const assetProfile = quoteSummary.assetProfile;
    // summaryDetail.marketCap is already in pounds for LSE shares; the
    // 52-week range comes in the quote's pence.
    const tradingCurrency = quote.currency ?? 'USD';
    const pence = this.isPence(tradingCurrency);

    const base: FundamentalsDraft = {
      ticker: ticker.toUpperCase(),
      marketCap: summaryDetail?.marketCap ?? null,
      totalAssets: keyStats?.totalAssets ?? null,
      totalDebt: financialData?.totalDebt ?? null,
      cashAndEquivalents: financialData?.totalCash ?? null,
      interestIncome: null,
      totalRevenue: null,
      sector: this.normalizeSector(assetProfile?.sector),
      industry: this.normalizeIndustry(assetProfile?.industry),
      peRatio: summaryDetail?.trailingPE ?? null,
      dividendYield: summaryDetail?.dividendYield ?? null,
      volume: quote.regularMarketVolume ?? null,
      week52High: this.fromPence(quote.fiftyTwoWeekHigh ?? null, pence),
      week52Low: this.fromPence(quote.fiftyTwoWeekLow ?? null, pence),
      currency: pence ? 'GBP' : tradingCurrency,
      reportingCurrency: this.financialCurrency(financialData),
    };

    // Revenue deliberately skips financialData.totalRevenue: that figure is
    // trailing-twelve-month, and revenue here is one quarter (as from FMP).
    const { sharesOutstanding } = await this.applyQuarterlyFigures(
      ticker,
      base,
    );
    base.marketCap ??= this.marketCap(
      sharesOutstanding,
      quote.regularMarketPrice,
      tradingCurrency,
    );
    return FinancialFundamentalsSchema.parse(base);
  }

  private async fundamentalsWithoutCrumb(
    ticker: string,
  ): Promise<FinancialFundamentals> {
    const [meta, profile, reportingCurrency] = await Promise.all([
      this.chartMeta(ticker),
      this.searchProfile(ticker),
      this.reportingCurrency(ticker),
    ]);
    const tradingCurrency =
      meta.currency ?? this.deriveCurrencyFromTicker(ticker);
    const pence = this.isPence(tradingCurrency);
    const base: FundamentalsDraft = {
      ticker: ticker.toUpperCase(),
      marketCap: null,
      totalAssets: null,
      totalDebt: null,
      cashAndEquivalents: null,
      interestIncome: null,
      totalRevenue: null,
      sector: this.normalizeSector(profile?.sector),
      industry: this.normalizeIndustry(profile?.industry),
      peRatio: null,
      dividendYield: null,
      volume: meta.regularMarketVolume ?? null,
      week52High: this.fromPence(meta.fiftyTwoWeekHigh ?? null, pence),
      week52Low: this.fromPence(meta.fiftyTwoWeekLow ?? null, pence),
      currency: pence ? 'GBP' : tradingCurrency,
      reportingCurrency,
    };

    const { sharesOutstanding } = await this.applyQuarterlyFigures(
      ticker,
      base,
    );
    // Shares × price overstates an ADR's market cap: the statements count
    // the company's home shares, while the price is per receipt (one TSM
    // ADR is five shares, one BABA ADR eight). A US listing that reports in
    // another currency is treated as one, and its market cap left unknown,
    // so the debt screen uses total assets instead of a ratio several
    // times too small. (quoteSummary's market cap, on the crumb path, is
    // correct for ADRs.)
    const usListing = tradingCurrency === 'USD' && !ticker.includes('.');
    const likelyAdr =
      usListing && reportingCurrency != null && reportingCurrency !== 'USD';
    base.marketCap = likelyAdr
      ? null
      : this.marketCap(
          sharesOutstanding,
          meta.regularMarketPrice,
          tradingCurrency,
        );
    return FinancialFundamentalsSchema.parse(base);
  }

  /**
   * Shares × price, in the trading currency (pounds for pence quotes). The
   * statements may be in another currency; MarketDataService converts them.
   */
  private marketCap(
    shares: number | null,
    price: number | null | undefined,
    currency: string | undefined,
  ): number | null {
    if (!shares || !price) return null;
    return Math.round(shares * (this.isPence(currency) ? price / 100 : price));
  }

  /**
   * Fills balance-sheet and income figures from the quarterly time series
   * (no crumb needed) where `base` has none. Revenue is the latest quarter's,
   * and interest income comes from the same quarter as the revenue it is
   * compared with, so the interest ratio never divides one quarter of
   * interest by a year of revenue. Returns the latest share count.
   */
  private async applyQuarterlyFigures(
    ticker: string,
    base: FundamentalsDraft,
  ): Promise<{ sharesOutstanding: number | null }> {
    let sharesOutstanding: number | null = null;
    try {
      const ts = await this.call(
        this.yf.fundamentalsTimeSeries(ticker, {
          period1: new Date(Date.now() - 365 * 86400000),
          type: 'quarterly',
          module: 'all',
        }),
      );

      const newestFirst = (ts as unknown as Array<Record<string, unknown>>)
        .filter((e) => e.periodType === '3M' && Object.keys(e).length >= 10)
        .reverse();
      const revenueOf = (q: Record<string, unknown>) =>
        finite(q.totalRevenue) ?? finite(q.operatingRevenue);

      const withInterest = newestFirst.find(
        (q) => finite(q.interestIncome) != null && revenueOf(q) != null,
      );
      if (withInterest) {
        base.interestIncome = finite(withInterest.interestIncome);
        base.totalRevenue = revenueOf(withInterest);
      }
      for (const q of newestFirst) {
        base.totalRevenue ??= revenueOf(q);
        base.totalDebt ??= finite(q.totalDebt);
        base.totalAssets ??= finite(q.totalAssets);
        base.cashAndEquivalents ??= finite(q.cashAndCashEquivalents);
        sharesOutstanding ??=
          finite(q.ordinarySharesNumber) ?? finite(q.shareIssued);
      }
    } catch (err) {
      this.logger.warn(
        `fundamentalsTimeSeries failed for ${ticker}: ${(err as Error).message}`,
      );
    }
    return { sharesOutstanding };
  }

  async getCandles(
    ticker: string,
    resolution: string,
    from?: number,
    to?: number,
    interval?: string,
  ): Promise<ChartCandle[]> {
    const yahooInterval = interval ? this.INTERVAL_MAP[interval] : null;
    const actualInterval = yahooInterval ?? this.defaultInterval(resolution);
    const period1 = from
      ? new Date(from * 1000)
      : this.period1FromResolution(resolution);

    const result = await this.call(
      this.yf.chart(ticker, {
        interval: actualInterval as '1m' | '5m' | '15m' | '1d' | '1wk',
        period1,
        ...(to ? { period2: new Date(to * 1000) } : {}),
      }),
    );

    const quotes =
      (result as { quotes?: Array<Record<string, unknown>> }).quotes ?? [];
    // Pence prices are already in "cents" of a pound, as buildQuote treats
    // them. Scaling them by 100 drew LSE charts 100x too high, ending in a
    // cliff down to the live (pound) price.
    const pence = this.isPence(
      (result as { meta?: YfChartMeta }).meta?.currency,
    );
    const toCents = (price: number) => Math.round(pence ? price : price * 100);

    const timestamps = quotes
      .filter(
        (q) =>
          q.date != null &&
          q.open != null &&
          q.high != null &&
          q.low != null &&
          q.close != null,
      )
      .map((q) => ({
        ts: Math.floor((q.date as Date).getTime() / 1000),
        open: q.open as number,
        high: q.high as number,
        low: q.low as number,
        close: q.close as number,
        volume: (q.volume as number) ?? 0,
      }));

    this.logger.log(
      `getCandles(${ticker}, ${resolution}, interval=${actualInterval}): ${quotes.length} raw quotes, ${timestamps.length} valid candles`,
    );

    return timestamps.map((t) => [
      t.ts,
      toCents(t.open),
      toCents(t.high),
      toCents(t.low),
      toCents(t.close),
      t.volume,
    ]);
  }

  async search(query: string): Promise<SearchResult[]> {
    const result = await this.call(this.yf.search(query));

    return (result.quotes ?? [])
      .filter((q: Record<string, unknown>) => q.quoteType === 'EQUITY')
      .map((q: Record<string, unknown>) => ({
        ticker: q.symbol as string,
        name: (q.longname ?? q.shortname ?? q.symbol) as string,
        sector: (q.sector as string) ?? null,
        exchange: (q.exchDisp as string) ?? null,
        currency: this.deriveCurrencyFromTicker(q.symbol as string),
      }));
  }

  getDepth(_ticker: string): Promise<MarketDepth | null> {
    return Promise.resolve(null);
  }
}
