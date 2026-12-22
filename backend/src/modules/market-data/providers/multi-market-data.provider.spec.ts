import { Logger } from '@nestjs/common';
import { MultiMarketDataProvider } from './multi-market-data.provider';
import type { IMarketDataProvider } from './market-data-provider.interface';
import type { MarketDepth } from '../acl/market-data.schemas';

/** Five levels a side at one price and size; (0, 0) is an empty book. */
function book(price: number, quantity: number): MarketDepth {
  const levels = Array.from({ length: 5 }, () => ({
    price,
    quantity,
    orders: quantity > 0 ? 3 : 0,
  }));
  return {
    ticker: 'AAPL',
    buy: levels,
    sell: levels,
    totalBuyQuantity: quantity * 5,
    totalSellQuantity: quantity * 5,
    timestamp: new Date().toISOString(),
    isSynthetic: false,
  };
}

function provider(depth: MarketDepth | null) {
  return {
    getDepth: jest.fn().mockResolvedValue(depth),
  } as unknown as IMarketDataProvider & { getDepth: jest.Mock };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('MultiMarketDataProvider depth', () => {
  it('passes over a book of zero-priced levels to a provider with real orders', async () => {
    const primary = provider(null);
    const fmp = provider(book(0, 0)); // what production got for AAPL
    const upstox = provider(book(342, 100));
    const multi = new MultiMarketDataProvider(primary, fmp, upstox);

    const depth = await multi.getDepth('AAPL');

    expect(depth?.buy[0].price).toBe(342);
    expect(upstox.getDepth).toHaveBeenCalledWith('AAPL');
  });

  it('returns no book when every provider sends only zero-priced levels', async () => {
    const multi = new MultiMarketDataProvider(
      provider(null),
      provider(book(0, 0)),
      provider(book(0, 0)),
    );

    await expect(multi.getDepth('AAPL')).resolves.toBeNull();
  });
});
