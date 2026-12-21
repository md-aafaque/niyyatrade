import { createRedisClient, redisRetryDelay } from './redis.module';

describe('createRedisClient', () => {
  it('keeps reconnecting with capped backoff instead of giving up', () => {
    expect(redisRetryDelay(1)).toBe(200);
    expect(redisRetryDelay(4)).toBe(800); // the old strategy gave up here
    expect(redisRetryDelay(1000)).toBe(5000);
  });

  it('wires the retry strategy and connects lazily', () => {
    const client = createRedisClient('redis://localhost:6399');
    try {
      expect(client.options.retryStrategy).toBe(redisRetryDelay);
      expect(client.options.lazyConnect).toBe(true);
      expect(client.status).toBe('wait');
    } finally {
      client.disconnect();
    }
  });
});
