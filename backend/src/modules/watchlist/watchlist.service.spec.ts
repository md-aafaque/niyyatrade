import { Logger } from '@nestjs/common';
import { WatchlistService } from './watchlist.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { MarketDataService } from '../market-data/market-data.service';
import type { ComplianceService } from '../compliance/compliance.service';
import type { Verdict } from '../compliance/engine/interfaces/evaluation-report.interface';

type Evaluate = (
  ticker: string,
  framework?: string,
  userId?: string,
) => Promise<{ verdict: Verdict }>;

function setup(
  watched: string[],
  evaluate: Evaluate,
  activeFrameworkId: string | null = null,
) {
  const prisma = {
    watchlist: {
      findFirst: jest.fn().mockResolvedValue({ id: 'w1', userId: 'u1' }),
      create: jest.fn(),
    },
    watchlistItem: {
      findMany: jest.fn().mockResolvedValue(
        watched.map((ticker, i) => ({
          id: `item-${i}`,
          addedAt: new Date('2026-12-22T00:00:00Z'),
          asset: { ticker, name: ticker, sector: 'Technology' },
        })),
      ),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({ activeFrameworkId }),
    },
  };
  const compliance = { evaluate: jest.fn(evaluate) };
  const service = new WatchlistService(
    prisma as unknown as PrismaService,
    {} as MarketDataService,
    compliance as unknown as ComplianceService,
  );
  return { service, compliance };
}

const verdictOf = (ticker: string, framework?: string): Verdict =>
  ticker === 'MO' && framework === 'halal-aaoifi'
    ? 'NON_COMPLIANT'
    : 'COMPLIANT';

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('WatchlistService.getCompliance', () => {
  it("gives every watched ticker's verdict under each framework asked for", async () => {
    const { service, compliance } = setup(['AAPL', 'MO'], (t, f) =>
      Promise.resolve({ verdict: verdictOf(t, f) }),
    );

    const result = await service.getCompliance('u1', ['halal-aaoifi', 'esg']);

    expect(result.items).toEqual([
      {
        ticker: 'AAPL',
        verdicts: { 'halal-aaoifi': 'COMPLIANT', esg: 'COMPLIANT' },
      },
      {
        ticker: 'MO',
        verdicts: { 'halal-aaoifi': 'NON_COMPLIANT', esg: 'COMPLIANT' },
      },
    ]);
    // The user's id goes along, so their custom frameworks and overrides apply.
    expect(compliance.evaluate).toHaveBeenCalledWith(
      'MO',
      'halal-aaoifi',
      'u1',
    );
  });

  it('uses the active framework when none is asked for', async () => {
    const { service, compliance } = setup(
      ['AAPL'],
      () => Promise.resolve({ verdict: 'COMPLIANT' }),
      'fw-active',
    );

    const result = await service.getCompliance('u1', []);

    expect(compliance.evaluate).toHaveBeenCalledWith('AAPL', 'fw-active', 'u1');
    expect(result.items[0].verdicts).toEqual({ 'fw-active': 'COMPLIANT' });
  });

  it("marks a ticker it can't evaluate as null instead of failing the list", async () => {
    const { service } = setup(['AAPL', 'MO'], (t) =>
      t === 'MO'
        ? Promise.reject(new Error('Market data provider error'))
        : Promise.resolve({ verdict: 'COMPLIANT' }),
    );

    const result = await service.getCompliance('u1', ['esg']);

    expect(result.items).toEqual([
      { ticker: 'AAPL', verdicts: { esg: 'COMPLIANT' } },
      { ticker: 'MO', verdicts: { esg: null } },
    ]);
  });

  it('works out at most four evaluations at a time', async () => {
    let inFlight = 0;
    let peak = 0;
    const tickers = Array.from({ length: 10 }, (_, i) => `T${i}`);
    const { service, compliance } = setup(tickers, async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      return { verdict: 'COMPLIANT' as Verdict };
    });

    await service.getCompliance('u1', ['esg']);

    expect(compliance.evaluate).toHaveBeenCalledTimes(10);
    expect(peak).toBe(4);
  });
});
