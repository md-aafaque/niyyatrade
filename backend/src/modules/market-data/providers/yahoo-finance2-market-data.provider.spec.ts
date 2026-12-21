import { Logger } from '@nestjs/common';
import { YahooFinance2MarketDataProvider } from './yahoo-finance2-market-data.provider';

interface FakeYahoo {
  quote: jest.Mock;
  quoteSummary: jest.Mock;
  chart: jest.Mock;
  search: jest.Mock;
  fundamentalsTimeSeries: jest.Mock;
}

// 11:00 New York time, inside the regular US session below.
const NOW = Date.parse('2026-12-21T16:00:00Z');
const BACKOFF = YahooFinance2MarketDataProvider.CRUMB_BACKOFF_MS;

const crumbRefused = () =>
  Promise.reject(
    new Error('Failed to get crumb, status 429, statusText: Too Many Requests'),
  );

const usSession = {
  pre: {
    start: new Date('2026-12-21T09:00:00Z'),
    end: new Date('2026-12-21T14:30:00Z'),
  },
  regular: {
    start: new Date('2026-12-21T14:30:00Z'),
    end: new Date('2026-12-21T21:00:00Z'),
  },
  post: {
    start: new Date('2026-12-21T21:00:00Z'),
    end: new Date('2026-12-22T01:00:00Z'),
  },
};

function chart(meta: Record<string, unknown> = {}) {
  return {
    meta: {
      symbol: 'JPM',
      currency: 'USD',
      regularMarketPrice: 306.31,
      regularMarketChangePercent: 0.684,
      regularMarketTime: new Date('2026-12-21T15:59:00Z'),
      regularMarketVolume: 4_170_142,
      fiftyTwoWeekHigh: 366.5,
      fiftyTwoWeekLow: 279.1,
      currentTradingPeriod: usSession,
      ...meta,
    },
    quotes: [],
  };
}

/** One quarterly time-series entry; real ones carry 80+ keys. */
function quarter(date: string, figures: Record<string, number>) {
  const padding = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [`otherFigure${i}`, i]),
  );
  return { periodType: '3M', date: new Date(date), ...padding, ...figures };
}

function setup() {
  const provider = new YahooFinance2MarketDataProvider();
  const yahoo: FakeYahoo = {
    quote: jest.fn(),
    quoteSummary: jest.fn(),
    chart: jest.fn(),
    search: jest.fn(),
    fundamentalsTimeSeries: jest.fn().mockResolvedValue([]),
  };
  (provider as unknown as { yf: FakeYahoo }).yf = yahoo;
  return { provider, yahoo };
}

let clock: jest.SpyInstance<number, []>;

beforeEach(() => {
  clock = jest.spyOn(Date, 'now').mockReturnValue(NOW);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('YahooFinance2MarketDataProvider quotes', () => {
  it('uses the quote API while Yahoo grants a crumb', async () => {
    const { provider, yahoo } = setup();
    yahoo.quote.mockResolvedValue({
      symbol: 'AAPL',
      regularMarketPrice: 342.48,
      regularMarketChangePercent: 1.2583,
      currency: 'USD',
      marketState: 'REGULAR',
    });

    await expect(provider.getQuote('AAPL')).resolves.toMatchObject({
      ticker: 'AAPL',
      priceCents: 34248,
      changePercent: 1.26,
      currency: 'USD',
      marketStatus: 'OPEN',
    });
    expect(yahoo.chart).not.toHaveBeenCalled();
  });

  it('falls back to chart() when the crumb is refused, then stops asking for one', async () => {
    const { provider, yahoo } = setup();
    yahoo.quote.mockImplementation(crumbRefused);
    yahoo.chart.mockResolvedValue(chart());

    await expect(provider.getQuote('JPM')).resolves.toMatchObject({
      ticker: 'JPM',
      priceCents: 30631,
      changePercent: 0.68,
      currency: 'USD',
      marketStatus: 'OPEN',
    });
    await provider.getQuote('JPM');
    expect(yahoo.quote).toHaveBeenCalledTimes(1);
    expect(yahoo.chart).toHaveBeenCalledTimes(2);

    // After the back-off the crumb path gets another chance.
    clock.mockReturnValue(NOW + BACKOFF + 1);
    yahoo.quote.mockResolvedValue({
      symbol: 'JPM',
      regularMarketPrice: 306.5,
      currency: 'USD',
      marketState: 'REGULAR',
    });
    await expect(provider.getQuote('JPM')).resolves.toMatchObject({
      priceCents: 30650,
    });
    expect(yahoo.quote).toHaveBeenCalledTimes(2);
  });

  it('leaves other errors to the next provider', async () => {
    const { provider, yahoo } = setup();
    yahoo.quote.mockRejectedValue(new Error('Quote not found for XXXX'));

    await expect(provider.getQuote('XXXX')).rejects.toThrow('Quote not found');
    expect(yahoo.chart).not.toHaveBeenCalled();
  });

  it.each([
    ['inside the regular session', '2026-12-21T16:00:00Z', {}, 'OPEN'],
    [
      'inside the window with no trade since it opened (a holiday)',
      '2026-12-21T16:00:00Z',
      { regularMarketTime: new Date('2026-12-18T20:59:59Z') },
      'CLOSED',
    ],
    ['before the open', '2026-12-21T12:00:00Z', {}, 'PRE_MARKET'],
    ['after the close', '2026-12-21T22:00:00Z', {}, 'POST_MARKET'],
    ['overnight', '2026-12-22T03:00:00Z', {}, 'CLOSED'],
    [
      'without session windows',
      '2026-12-21T16:00:00Z',
      { currentTradingPeriod: undefined },
      'UNKNOWN',
    ],
  ])(
    'derives the market status from chart() %s',
    async (_case, at, meta, expected) => {
      const { provider, yahoo } = setup();
      clock.mockReturnValue(Date.parse(at));
      yahoo.quote.mockImplementation(crumbRefused);
      yahoo.chart.mockResolvedValue(chart(meta));

      const quote = await provider.getQuote('JPM');
      expect(quote.marketStatus).toBe(expected);
    },
  );
});

describe('YahooFinance2MarketDataProvider fundamentals', () => {
  it('builds them without a crumb: profile from search, figures from the time series', async () => {
    const { provider, yahoo } = setup();
    yahoo.quoteSummary.mockImplementation(crumbRefused);
    yahoo.quote.mockImplementation(crumbRefused);
    yahoo.chart.mockResolvedValue(chart());
    yahoo.search.mockResolvedValue({
      quotes: [
        { symbol: 'JPM.MX', sector: 'Industrials' },
        {
          symbol: 'JPM',
          sector: 'Financial Services',
          industry: 'Banks—Diversified',
        },
      ],
    });
    yahoo.fundamentalsTimeSeries.mockResolvedValue([
      quarter('2026-06-30', {
        interestIncome: 51e9,
        totalRevenue: 49e9,
        totalDebt: 500e9,
        ordinarySharesNumber: 2.7e9,
      }),
      quarter('2026-09-30', {
        interestIncome: 53.056e9,
        operatingRevenue: 50.172e9,
        totalDebt: 531.499e9,
        totalAssets: 5.091545e12,
        cashAndCashEquivalents: 326.271e9,
        ordinarySharesNumber: 2_655_609_509,
      }),
    ]);

    const f = await provider.getFundamentals('JPM');

    expect(f).toMatchObject({
      ticker: 'JPM',
      sector: 'Financials',
      industry: 'Banks - Diversified',
      interestIncome: 53.056e9,
      totalRevenue: 50.172e9,
      totalDebt: 531.499e9,
      totalAssets: 5.091545e12,
      cashAndEquivalents: 326.271e9,
      marketCap: Math.round(2_655_609_509 * 306.31),
      week52High: 366.5,
      week52Low: 279.1,
      volume: 4_170_142,
      peRatio: null,
      currency: 'USD',
    });
    expect(yahoo.quoteSummary).toHaveBeenCalledTimes(1);
  });

  it('compares interest income with revenue from the same quarter, not with a year of revenue', async () => {
    const { provider, yahoo } = setup();
    yahoo.quoteSummary.mockResolvedValue({
      financialData: { totalRevenue: 400e9, totalDebt: 100e9, totalCash: 50e9 },
      summaryDetail: { marketCap: 3e12, trailingPE: 30, dividendYield: 0.005 },
      defaultKeyStatistics: {},
      assetProfile: { sector: 'Technology', industry: 'Consumer Electronics' },
    });
    yahoo.quote.mockResolvedValue({ regularMarketPrice: 200, currency: 'USD' });
    yahoo.fundamentalsTimeSeries.mockResolvedValue([
      quarter('2026-06-30', { interestIncome: 1e9, totalRevenue: 100e9 }),
      quarter('2026-09-30', { totalRevenue: 110e9 }),
    ]);

    const f = await provider.getFundamentals('AAPL');

    expect(f.interestIncome).toBe(1e9);
    expect(f.totalRevenue).toBe(100e9);
    expect(f.marketCap).toBe(3e12);
    expect(f.totalDebt).toBe(100e9);
    expect(f.peRatio).toBe(30);
    expect(yahoo.chart).not.toHaveBeenCalled();
    expect(yahoo.search).not.toHaveBeenCalled();
  });

  it("reports the latest quarter's revenue when no quarter shows interest income", async () => {
    const { provider, yahoo } = setup();
    yahoo.quoteSummary.mockResolvedValue({
      financialData: { totalRevenue: 400e9 },
      assetProfile: { sector: 'Technology' },
    });
    yahoo.quote.mockResolvedValue({ regularMarketPrice: 200, currency: 'USD' });
    yahoo.fundamentalsTimeSeries.mockResolvedValue([
      quarter('2026-06-30', { operatingRevenue: 95e9 }),
      quarter('2026-09-30', {
        operatingRevenue: 114.477e9,
        ordinarySharesNumber: 14.5e9,
      }),
    ]);

    const f = await provider.getFundamentals('AAPL');

    expect(f.interestIncome).toBeNull();
    expect(f.totalRevenue).toBe(114.477e9);
    expect(f.marketCap).toBe(Math.round(14.5e9 * 200));
  });
});
