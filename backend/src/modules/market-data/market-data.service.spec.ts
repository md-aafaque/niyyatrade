import { HttpException, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { MarketDataService } from './market-data.service';
import type { FxService } from '../fx/fx.service';
import type { IMarketDataProvider } from './providers/market-data-provider.interface';
import type {
  ChartCandle,
  FinancialFundamentals,
  MarketDepth,
  MarketQuote,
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

const aaplQuote: MarketQuote = {
  ticker: 'AAPL',
  priceCents: 34201,
  changePercent: 0.4,
  timestamp: '2026-12-31T15:00:00.000Z',
  currency: 'USD',
  marketStatus: 'OPEN',
};

const candles: ChartCandle[] = [
  [1767110400, 34000, 34500, 33900, 34201, 1_000_000],
  [1767196800, 34201, 34600, 34100, 34400, 900_000],
];

/** Redis that keeps what it's given, preloaded with `entries`. */
function memoryRedis(entries: Record<string, unknown> = {}) {
  const store = new Map(
    Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]),
  );
  return {
    get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    setex: jest.fn((key: string, _ttl: number, value: string) => {
      store.set(key, value);
      return Promise.resolve('OK');
    }),
  };
}

function serviceWith(
  provider: Partial<Record<keyof IMarketDataProvider, jest.Mock>>,
  redis: { get: jest.Mock; setex: jest.Mock } = memoryRedis(),
) {
  return new MarketDataService(
    provider as unknown as IMarketDataProvider,
    redis as unknown as Redis,
    { getRate: jest.fn().mockResolvedValue(1) } as unknown as FxService,
  );
}

/** Lets every pending promise callback run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('MarketDataService request coalescing', () => {
  it('shares one provider call among concurrent requests for the same quote', async () => {
    let answer!: (quote: MarketQuote) => void;
    const provider = {
      getQuote: jest.fn(
        () =>
          new Promise<MarketQuote>((resolve) => {
            answer = resolve;
          }),
      ),
    };
    const service = serviceWith(provider);

    const requests = [
      service.getQuote('AAPL'),
      service.getQuote('AAPL'),
      service.getQuote('aapl'),
    ];
    await settle();
    answer(aaplQuote);

    await expect(Promise.all(requests)).resolves.toEqual([
      aaplQuote,
      aaplQuote,
      aaplQuote,
    ]);
    expect(provider.getQuote).toHaveBeenCalledTimes(1);
  });

  it('asks the provider again once a shared call has failed', async () => {
    const provider = {
      getQuote: jest
        .fn()
        .mockRejectedValueOnce(new Error('Yahoo refused'))
        .mockResolvedValueOnce(aaplQuote),
    };
    const redis = {
      get: jest.fn().mockResolvedValue(null),
      setex: jest.fn().mockResolvedValue('OK'),
    };
    const service = serviceWith(provider, redis);

    await expect(service.getQuote('AAPL')).rejects.toBeInstanceOf(
      HttpException,
    );
    await expect(service.getQuote('AAPL')).resolves.toEqual(aaplQuote);
    expect(provider.getQuote).toHaveBeenCalledTimes(2);
  });

  it('shares one call for concurrent fundamentals requests too', async () => {
    const provider = {
      getFundamentals: jest.fn().mockResolvedValue(diageo()),
    };
    const service = serviceWith(provider);

    await Promise.all([
      service.getFundamentals('DEO'),
      service.getFundamentals('DEO'),
    ]);

    expect(provider.getFundamentals).toHaveBeenCalledTimes(1);
  });
});

describe('MarketDataService last good copy', () => {
  it('keeps a week-long copy of complete fundamentals', async () => {
    const { redis, service } = setup(diageo());
    await service.getFundamentals('DEO');
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v4:fundamentals:DEO:last-good',
      7 * 86400,
      expect.any(String),
    );
  });

  it('keeps no copy of incomplete fundamentals', async () => {
    const { redis, service } = setup(diageo({ sector: null, industry: null }));
    await service.getFundamentals('DEO');
    expect(redis.setex).not.toHaveBeenCalledWith(
      'md:v4:fundamentals:DEO:last-good',
      expect.anything(),
      expect.anything(),
    );
  });

  it('answers with the last complete fundamentals when the provider fails', async () => {
    const service = serviceWith(
      {
        getFundamentals: jest
          .fn()
          .mockRejectedValue(new Error('Yahoo refused')),
      },
      memoryRedis({ 'md:v4:fundamentals:DEO:last-good': diageo() }),
    );

    await expect(service.getFundamentals('DEO')).resolves.toEqual(diageo());
  });

  it('still reports the provider error when there is no copy', async () => {
    const service = serviceWith({
      getFundamentals: jest.fn().mockRejectedValue(new Error('Yahoo refused')),
    });

    const err = await service.getFundamentals('DEO').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(502);
  });

  it('answers an incomplete fetch with the last complete copy and rechecks in 10 minutes', async () => {
    const redis = memoryRedis({
      'md:v4:fundamentals:DEO:last-good': diageo(),
    });
    const service = serviceWith(
      {
        getFundamentals: jest
          .fn()
          .mockResolvedValue(diageo({ sector: null, industry: null })),
      },
      redis,
    );

    await expect(service.getFundamentals('DEO')).resolves.toEqual(diageo());
    expect(redis.setex).toHaveBeenCalledWith(
      'md:v4:fundamentals:DEO',
      600,
      JSON.stringify(diageo()),
    );
  });

  it('answers with the last good candles when the provider fails', async () => {
    const service = serviceWith(
      { getCandles: jest.fn().mockRejectedValue(new Error('Yahoo refused')) },
      memoryRedis({ 'md:v4:candles:AAPL:1M:1d:last-good': candles }),
    );

    await expect(
      service.getCandles('AAPL', '1M', undefined, undefined, '1d'),
    ).resolves.toEqual(candles);
  });

  it('keeps a copy of candles only when there are some', async () => {
    const redis = memoryRedis();
    const provider = {
      getCandles: jest
        .fn()
        .mockResolvedValueOnce(candles)
        .mockResolvedValue([]),
    };
    const service = serviceWith(provider, redis);

    await service.getCandles('AAPL', '1M', undefined, undefined, '1d');
    await service.getCandles('AAPL', '1Y', undefined, undefined, '1wk');

    expect(redis.setex).toHaveBeenCalledWith(
      'md:v4:candles:AAPL:1M:1d:last-good',
      86400,
      JSON.stringify(candles),
    );
    expect(redis.setex).not.toHaveBeenCalledWith(
      'md:v4:candles:AAPL:1Y:1wk:last-good',
      expect.anything(),
      expect.anything(),
    );
  });

  it('never answers with an old quote, which a trade could execute on', async () => {
    const redis = memoryRedis({ 'md:v4:quote:AAPL:last-good': aaplQuote });
    const service = serviceWith(
      { getQuote: jest.fn().mockRejectedValue(new Error('Yahoo refused')) },
      redis,
    );

    await expect(service.getQuote('AAPL')).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(redis.get).not.toHaveBeenCalledWith('md:v4:quote:AAPL:last-good');
  });
});
