import type { IMarketDataProvider } from './market-data-provider.interface';
import type {
  MarketQuote,
  FinancialFundamentals,
  ChartCandle,
  SearchResult,
  MarketDepth,
} from '../acl/market-data.schemas';

/**
 * Stands in for a fallback provider whose credentials aren't configured.
 * Lookups fail (so the chain moves on or reports an honest error) and
 * search/depth come back empty. Used in production instead of the mock
 * provider, whose canned prices must never back a real paper trade.
 */
export class UnavailableMarketDataProvider implements IMarketDataProvider {
  constructor(private readonly providerName: string) {}

  private unavailable(): Promise<never> {
    return Promise.reject(new Error(`${this.providerName} is not configured`));
  }

  getQuote(): Promise<MarketQuote> {
    return this.unavailable();
  }

  getFundamentals(): Promise<FinancialFundamentals> {
    return this.unavailable();
  }

  getCandles(): Promise<ChartCandle[]> {
    return this.unavailable();
  }

  search(): Promise<SearchResult[]> {
    return Promise.resolve([]);
  }

  getDepth(): Promise<MarketDepth | null> {
    return Promise.resolve(null);
  }
}
