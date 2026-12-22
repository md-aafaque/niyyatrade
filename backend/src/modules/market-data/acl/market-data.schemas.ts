import { z } from 'zod';

const SectorEnum = z.enum([
  'Technology',
  'Financials',
  'Energy',
  'Healthcare',
  'Consumer Cyclical',
  'Consumer Defensive',
  'Communication Services',
  'Industrials',
  'Basic Materials',
  'Real Estate',
  'Utilities',
  'Other',
]);

export const MarketQuoteSchema = z.object({
  ticker: z.string().toUpperCase(),
  priceCents: z.number().int().positive(),
  changePercent: z.number(),
  timestamp: z.string().datetime(),
  currency: z.string().default('USD'),
  marketStatus: z
    .enum(['OPEN', 'CLOSED', 'PRE_MARKET', 'POST_MARKET', 'UNKNOWN'])
    .default('UNKNOWN'),
});

export type MarketQuote = z.infer<typeof MarketQuoteSchema>;

export const FinancialFundamentalsSchema = z.object({
  ticker: z.string().toUpperCase(),
  marketCap: z.coerce.number().nullable(),
  totalAssets: z.coerce.number().nullable(),
  totalDebt: z.preprocess((val) => {
    if (val === 'N/A' || val === '' || val === undefined || val === null)
      return null;
    return val;
  }, z.coerce.number().nullable()),
  cashAndEquivalents: z.coerce.number().nullable(),
  interestIncome: z.coerce.number().nullable(),
  totalRevenue: z.coerce.number().nullable(),
  sector: SectorEnum.nullable(),
  industry: z.string().nullable(),
  peRatio: z.coerce.number().nullable(),
  dividendYield: z.coerce.number().nullable(),
  volume: z.coerce.number().nullable(),
  week52High: z.coerce.number().nullable(),
  week52Low: z.coerce.number().nullable(),
  /** Trading currency (ISO code). Market cap and prices are in it. */
  currency: z.string().default('USD'),
  /**
   * Currency of the company's statements (debt, assets, cash, interest,
   * revenue), when the provider knows it. MarketDataService converts those
   * figures to `currency` and keeps this as a record of where they came from.
   */
  reportingCurrency: z.string().nullable().optional(),
});

export type FinancialFundamentals = z.infer<typeof FinancialFundamentalsSchema>;

export const ChartCandleSchema = z.tuple([
  z.number(),
  z.number(),
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);

export type ChartCandle = z.infer<typeof ChartCandleSchema>;

export const SearchResultSchema = z.object({
  ticker: z.string(),
  name: z.string(),
  sector: z.string().nullable(),
  exchange: z.string().nullable(),
  currency: z.string().nullable().default('USD'),
});

export type SearchResult = z.infer<typeof SearchResultSchema>;

export const DepthLevelSchema = z.object({
  price: z.number(),
  quantity: z.number(),
  orders: z.number(),
});

export type DepthLevel = z.infer<typeof DepthLevelSchema>;

export const MarketDepthSchema = z.object({
  ticker: z.string().toUpperCase(),
  buy: z.array(DepthLevelSchema),
  sell: z.array(DepthLevelSchema),
  totalBuyQuantity: z.number(),
  totalSellQuantity: z.number(),
  timestamp: z.string().datetime(),
  // True when the book is modeled from the last price (no venue data).
  // The UI must label it indicative — never real liquidity.
  isSynthetic: z.boolean().optional().default(false),
});

export type MarketDepth = z.infer<typeof MarketDepthSchema>;

/**
 * Whether a book holds any real order: venues send five zero-priced levels
 * when there are none, which must not count as a book.
 */
export function hasPricedLevels(depth: MarketDepth): boolean {
  return [...depth.buy, ...depth.sell].some(
    (level) => level.price > 0 && level.quantity > 0,
  );
}
