import type { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { createMarketDataProvider } from './create-market-data-provider';
import { YahooFinance2MarketDataProvider } from './yahoo-finance2-market-data.provider';
import { MultiMarketDataProvider } from './multi-market-data.provider';
import { MockMarketDataProvider } from './mock-market-data.provider';
import { FmpMarketDataProvider } from './fmp-market-data.provider';
import { UnavailableMarketDataProvider } from './unavailable-market-data.provider';

const redis = {} as Redis;

function configWith(env: Record<string, string>): ConfigService {
  return {
    get: (key: string, fallback?: unknown) => env[key] ?? fallback,
  } as unknown as ConfigService;
}

// The fallback slots are private; read them for assertions only.
const slots = (p: unknown) =>
  p as { fmp: unknown; upstox: unknown; primary: unknown };

describe('createMarketDataProvider', () => {
  it('boots in production with no FMP or Upstox key, on Yahoo alone', () => {
    const provider = createMarketDataProvider(
      configWith({ NODE_ENV: 'production' }),
      redis,
    );
    expect(provider).toBeInstanceOf(YahooFinance2MarketDataProvider);
  });

  it('never fills a missing fallback with mock prices in production', () => {
    const provider = createMarketDataProvider(
      configWith({ NODE_ENV: 'production', FMP_API_KEY: 'k1,k2' }),
      redis,
    );
    expect(provider).toBeInstanceOf(MultiMarketDataProvider);
    expect(slots(provider).fmp).toBeInstanceOf(FmpMarketDataProvider);
    expect(slots(provider).upstox).toBeInstanceOf(
      UnavailableMarketDataProvider,
    );
  });

  it('uses the mock provider for a missing fallback in development', () => {
    const provider = createMarketDataProvider(
      configWith({ NODE_ENV: 'development', FMP_API_KEY: 'k1' }),
      redis,
    );
    expect(slots(provider).upstox).toBeInstanceOf(MockMarketDataProvider);
  });
});

describe('UnavailableMarketDataProvider', () => {
  const provider = new UnavailableMarketDataProvider('Upstox');

  it('fails lookups so the chain moves on', async () => {
    await expect(provider.getQuote()).rejects.toThrow(
      'Upstox is not configured',
    );
    await expect(provider.getFundamentals()).rejects.toThrow();
    await expect(provider.getCandles()).rejects.toThrow();
  });

  it('returns nothing for search and depth', async () => {
    await expect(provider.search()).resolves.toEqual([]);
    await expect(provider.getDepth()).resolves.toBeNull();
  });
});
