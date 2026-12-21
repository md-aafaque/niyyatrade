import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { createRedisClient } from '../../redis/redis.module';
import type { IMarketDataProvider } from './market-data-provider.interface';
import { YahooFinance2MarketDataProvider } from './yahoo-finance2-market-data.provider';
import { FmpMarketDataProvider } from './fmp-market-data.provider';
import { UpstoxMarketDataProvider } from './upstox-market-data.provider';
import { MultiMarketDataProvider } from './multi-market-data.provider';
import { MockMarketDataProvider } from './mock-market-data.provider';
import { UnavailableMarketDataProvider } from './unavailable-market-data.provider';

const logger = new Logger('MarketDataProvider');

/**
 * Yahoo Finance is always the primary source (no key needed). FMP and
 * Upstox are optional fallbacks: with neither key we run on Yahoo alone,
 * in production too, rather than refusing to boot.
 */
export function createMarketDataProvider(
  config: ConfigService,
  redis: Redis,
): IMarketDataProvider {
  const isProd = config.get<string>('NODE_ENV') === 'production';
  const fmpKey = config.get<string>('FMP_API_KEY');
  const upstoxToken = config.get<string>('UPSTOX_ACCESS_TOKEN');

  const yahoo = new YahooFinance2MarketDataProvider();
  const fmp = fmpKey ? new FmpMarketDataProvider(config, redis) : null;
  const upstox = upstoxToken
    ? new UpstoxMarketDataProvider(
        config,
        createRedisClient(
          config.get<string>('REDIS_URL', 'redis://localhost:6379'),
        ),
      )
    : null;

  if (!fmp && !upstox) {
    if (isProd) {
      logger.warn(
        'FMP_API_KEY and UPSTOX_ACCESS_TOKEN not set: market data comes from Yahoo Finance only',
      );
    }
    return yahoo;
  }

  // A missing fallback gets canned prices in development, but in production
  // it simply fails over: fabricated prices must never back a trade.
  const missing = (name: string): IMarketDataProvider =>
    isProd
      ? new UnavailableMarketDataProvider(name)
      : new MockMarketDataProvider();

  return new MultiMarketDataProvider(
    yahoo,
    fmp ?? missing('FMP'),
    upstox ?? missing('Upstox'),
  );
}
