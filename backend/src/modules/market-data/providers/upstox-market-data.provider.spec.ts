import type { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { UpstoxMarketDataProvider } from './upstox-market-data.provider';

interface SearchHit {
  instrument_key: string;
  trading_symbol: string;
}

function setup(hits: SearchHit[]) {
  const redis = {
    get: jest.fn().mockResolvedValue(null),
    setex: jest.fn().mockResolvedValue('OK'),
  };
  const config = { get: jest.fn().mockReturnValue('token') };
  const provider = new UpstoxMarketDataProvider(
    config as unknown as ConfigService,
    redis as unknown as Redis,
  );
  const fetch = jest.fn().mockResolvedValue(hits);
  (provider as unknown as { fetch: jest.Mock }).fetch = fetch;
  return { provider, redis, fetch };
}

describe('UpstoxMarketDataProvider instruments', () => {
  it('refuses symbols outside NSE and BSE without asking Upstox', async () => {
    // What Upstox's fuzzy search does with a US symbol: an Indian company.
    const { provider, fetch } = setup([
      { instrument_key: 'NSE_EQ|INE0AAPL01', trading_symbol: 'AAPLINDIA' },
    ]);

    await expect(provider.resolveInstrumentKey('AAPL')).rejects.toThrow(
      'Upstox lists NSE and BSE instruments only, not AAPL',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('takes the exact symbol, not the first search hit', async () => {
    const { provider, redis } = setup([
      { instrument_key: 'NSE_EQ|INE0TCSP01', trading_symbol: 'TCSPOWER' },
      { instrument_key: 'NSE_EQ|INE467B01029', trading_symbol: 'TCS' },
    ]);

    await expect(
      provider.resolveInstrumentKey('TCS.NS'),
    ).resolves.toMatchObject({ instrument_key: 'NSE_EQ|INE467B01029' });
    expect(redis.setex).toHaveBeenCalledWith(
      'upstox:v2:instrument:NSE:TCS',
      expect.any(Number),
      expect.any(String),
    );
  });

  it('fails, and caches nothing, when no hit has the exact symbol', async () => {
    const { provider, redis } = setup([
      { instrument_key: 'NSE_EQ|INE0RPP001', trading_symbol: 'RELIANCEPP' },
    ]);

    await expect(provider.resolveInstrumentKey('RELIANCE.NS')).rejects.toThrow(
      'No Upstox instrument named RELIANCE on NSE',
    );
    expect(redis.setex).not.toHaveBeenCalled();
  });

  it('keeps NSE and BSE listings of one symbol apart', async () => {
    const { provider, fetch, redis } = setup([
      { instrument_key: 'BSE_EQ|INE002A01018', trading_symbol: 'RELIANCE' },
    ]);

    await provider.resolveInstrumentKey('RELIANCE.BO');

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('exchanges=BSE'),
    );
    expect(redis.setex).toHaveBeenCalledWith(
      'upstox:v2:instrument:BSE:RELIANCE',
      expect.any(Number),
      expect.any(String),
    );
  });
});
