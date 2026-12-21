import { Global, Module, OnModuleDestroy, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/** Reconnect backoff: 200 ms, 400 ms, ... capped at 5 s, retrying forever. */
export function redisRetryDelay(attempt: number): number {
  return Math.min(attempt * 200, 5000);
}

export function createRedisClient(url: string): Redis {
  const client = new Redis(url, {
    // Fail an individual command fast while disconnected; every call site
    // already degrades (cache miss, throttler fails open, watcher skips).
    maxRetriesPerRequest: 3,
    // Never give up reconnecting. Returning null (the old behaviour after
    // 3 attempts) ends the client for good, so one restart of a free Key
    // Value instance stopped the cache, throttler and order-watcher lock
    // until the next deploy.
    retryStrategy: redisRetryDelay,
    lazyConnect: true,
  });
  // Connection errors surface through /health; don't crash or spam logs.
  client.on('error', () => undefined);
  return client;
}

@Global()
@Module({
  providers: [
    {
      provide: 'REDIS_CLIENT',
      useFactory: (configService: ConfigService) => {
        const url = configService.get<string>(
          'REDIS_URL',
          'redis://localhost:6379',
        );
        const client = createRedisClient(url);
        // Non-blocking: let HTTP listen first so Render health checks pass
        // while Redis (also sleeping on free tier) wakes up. Commands queue
        // until ready; failures are handled per-call-site.
        void client.connect().catch(() => undefined);
        return client;
      },
      inject: [ConfigService],
    },
  ],
  exports: ['REDIS_CLIENT'],
})
export class RedisModule implements OnModuleDestroy {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async onModuleDestroy() {
    await this.redis.quit();
  }
}
