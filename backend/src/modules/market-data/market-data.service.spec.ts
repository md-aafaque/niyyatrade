import type Redis from 'ioredis';
import { MarketDataService } from './market-data.service';
import type { IMarketDataProvider } from './providers/market-data-provider.interface';
import type { FinancialFundamentals } from './acl/market-data.schemas';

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

function setup(result: FinancialFundamentals) {
  const redis = {
    get: jest.fn().mockResolvedValue(null),
    setex: jest.fn().mockResolvedValue('OK'),
  };
  const provider = { getFundamentals: jest.fn().mockResolvedValue(result) };
  const service = new MarketDataService(
    provider as unknown as IMarketDataProvider,
    redis as unknown as Redis,
  );
  return { redis, service };
}

describe('MarketDataService fundamentals cache', () => {
  it('keeps complete fundamentals for a day', async () => {
    const { redis, service } = setup(diageo());
    await service.getFundamentals('DEO');
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v3:fundamentals:DEO',
      86400,
      expect.any(String),
    );
  });

  it('rechecks fundamentals without a sector after 10 minutes', async () => {
    const { redis, service } = setup(diageo({ sector: null, industry: null }));
    await service.getFundamentals('DEO');
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v3:fundamentals:DEO',
      600,
      expect.any(String),
    );
  });
});
