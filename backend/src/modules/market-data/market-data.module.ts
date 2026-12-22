import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { FxModule } from '../fx/fx.module';
import { MarketDataController } from './market-data.controller';
import { MarketDataService } from './market-data.service';
import { MockMarketDataProvider } from './providers/mock-market-data.provider';
import { FmpMarketDataProvider } from './providers/fmp-market-data.provider';
import { createMarketDataProvider } from './providers/create-market-data-provider';
import type { IMarketDataProvider } from './providers/market-data-provider.interface';

@Module({
  imports: [FxModule],
  controllers: [MarketDataController],
  providers: [
    MarketDataService,
    {
      provide: 'MARKET_DATA_PROVIDER',
      useFactory: (
        configService: ConfigService,
        redis: Redis,
      ): IMarketDataProvider => createMarketDataProvider(configService, redis),
      inject: [ConfigService, 'REDIS_CLIENT'],
    },
    MockMarketDataProvider,
    FmpMarketDataProvider,
  ],
  exports: [MarketDataService],
})
export class MarketDataModule {}
