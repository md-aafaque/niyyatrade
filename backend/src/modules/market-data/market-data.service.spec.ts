import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { MarketDataService } from './market-data.service';
import type { FxService } from '../fx/fx.service';
import type { IMarketDataProvider } from './providers/market-data-provider.interface';
import type {
  FinancialFundamentals,
  MarketDepth,
} from './acl/market-data.schemas';

const diageo = (
  overrides: Partial<FinancialFundamentals> = {},
): FinancialFundamentals => ({
  ticker: 'DEO',
  marketCap: 215e9,
  totalAssets: null,
  totalDebt: 22e9,
  cashAndEquivalents: null,
  interestIncome: null,
  totalRevenue: null,
  sector: 'Consumer Defensive',
  industry: 'Beverages - Wineries & Distilleries',
  peRatio: null,
  dividendYield: null,
  volume: null,
  week52High: null,
  week52Low: null,
  currency: 'USD',
  ...overrides,
});

/** Infosys on NSE: trades in INR, reports in USD (Yahoo, 2026-12-22). */
const infosys = (
  overrides: Partial<FinancialFundamentals> = {},
): FinancialFundamentals => ({
  ticker: 'INFY.NS',
  marketCap: 4.529e12,
  totalAssets: 17.2e9,
  totalDebt: 516e6,
  cashAndEquivalents: 2.1e9,
  interestIncome: 95e6,
  totalRevenue: 5.08e9,
  sector: 'Technology',
  industry: 'Information Technology Services',
  peRatio: 22.1,
  dividendYield: 0.03,
  volume: 6_400_000,
  week52High: 1700,
  week52Low: 1100,
  currency: 'INR',
  reportingCurrency: 'USD',
  ...overrides,
});

function setup(result: FinancialFundamentals) {
  const redis = {
    get: jest.fn().mockResolvedValue(null),
    setex: jest.fn().mockResolvedValue('OK'),
  };
  const provider = { getFundamentals: jest.fn().mockResolvedValue(result) };
  const fx = { getRate: jest.fn().mockResolvedValue(92.59) };
  const service = new MarketDataService(
    provider as unknown as IMarketDataProvider,
    redis as unknown as Redis,
    fx as unknown as FxService,
  );
  return { redis, fx, service };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('MarketDataService fundamentals cache', () => {
  it('keeps complete fundamentals for a day', async () => {
    const { redis, service } = setup(diageo());
    await service.getFundamentals('DEO');
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v4:fundamentals:DEO',
      86400,
      expect.any(String),
    );
  });

  it('rechecks fundamentals without a sector after 10 minutes', async () => {
    const { redis, service } = setup(diageo({ sector: null, industry: null }));
    await service.getFundamentals('DEO');
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v4:fundamentals:DEO',
      600,
      expect.any(String),
    );
  });
});

describe('MarketDataService statement currency', () => {
  it('converts statement figures to the trading currency, so debt and market cap match', async () => {
    const { redis, fx, service } = setup(infosys());

    const f = await service.getFundamentals('INFY.NS');

    expect(fx.getRate).toHaveBeenCalledWith('USD', 'INR');
    expect(f).toMatchObject({
      totalDebt: Math.round(516e6 * 92.59),
      totalAssets: Math.round(17.2e9 * 92.59),
      cashAndEquivalents: Math.round(2.1e9 * 92.59),
      interestIncome: Math.round(95e6 * 92.59),
      totalRevenue: Math.round(5.08e9 * 92.59),
      // Already in rupees, or not money: left alone.
      marketCap: 4.529e12,
      week52High: 1700,
      volume: 6_400_000,
      peRatio: 22.1,
      currency: 'INR',
      reportingCurrency: 'USD',
    });
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v4:fundamentals:INFY.NS',
      86400,
      expect.any(String),
    );
  });

  it('leaves figures alone when the company reports in its trading currency', async () => {
    const { fx, service } = setup(diageo({ reportingCurrency: 'USD' }));

    const f = await service.getFundamentals('DEO');

    expect(fx.getRate).not.toHaveBeenCalled();
    expect(f.totalDebt).toBe(22e9);
  });

  it("drops statement figures it can't convert, and rechecks them in 10 minutes", async () => {
    const { redis, fx, service } = setup(infosys());
    fx.getRate.mockRejectedValue(
      new Error('FX rate not available for USD/INR'),
    );

    const f = await service.getFundamentals('INFY.NS');

    expect(f).toMatchObject({
      totalDebt: null,
      totalAssets: null,
      cashAndEquivalents: null,
      interestIncome: null,
      totalRevenue: null,
      marketCap: 4.529e12,
      sector: 'Technology',
    });
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v4:fundamentals:INFY.NS',
      600,
      expect.any(String),
    );
  });
});

describe('MarketDataService depth', () => {
  it('models an indicative book when the provider sends only zero-priced levels', async () => {
    const empty = { price: 0, quantity: 0, orders: 0 };
    const zeroBook: MarketDepth = {
      ticker: 'AAPL',
      buy: [empty, empty, empty, empty, empty],
      sell: [empty, empty, empty, empty, empty],
      totalBuyQuantity: 0,
      totalSellQuantity: 0,
      timestamp: new Date().toISOString(),
      isSynthetic: false,
    };
    const provider = {
      getDepth: jest.fn().mockResolvedValue(zeroBook),
      getQuote: jest.fn().mockResolvedValue({
        ticker: 'AAPL',
        priceCents: 34201,
        changePercent: 0,
        timestamp: new Date().toISOString(),
        currency: 'USD',
        marketStatus: 'POST_MARKET',
      }),
    };
    const redis = {
      get: jest.fn().mockResolvedValue(null),
      setex: jest.fn().mockResolvedValue('OK'),
    };
    const service = new MarketDataService(
      provider as unknown as IMarketDataProvider,
      redis as unknown as Redis,
      {} as FxService,
    );

    const depth = await service.getDepth('AAPL');

    expect(depth?.isSynthetic).toBe(true);
    expect(depth?.buy[0].price).toBeCloseTo(342.01 - 342.01 * 0.001, 2);
  });
});
