import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AssetService } from './asset.service';
import { AdminTokenGuard } from '../../shared/guards/admin-token.guard';

@ApiTags('Assets')
@Controller('assets')
export class AssetController {
  constructor(private readonly assetService: AssetService) {}

  @Get('search')
  @ApiOperation({
    summary: 'Search assets from DB universe (sector/exchange filters)',
  })
  async search(
    @Query('q') q?: string,
    @Query('sector') sector?: string,
    @Query('exchange') exchange?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.assetService.search({
      q,
      sector,
      exchange,
      limit: limit ? parseInt(limit, 10) : undefined,
      cursor,
    });
  }

  // Each call fans out to up to 100 upstream fundamentals lookups, so it is
  // admin-only (X-Admin-Token) instead of open to any visitor.
  @Post('enrich')
  @UseGuards(AdminTokenGuard)
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Enrich Unknown sectors via fundamentals (admin only)',
  })
  async enrich(@Query('limit') limit?: string) {
    const l = limit ? parseInt(limit, 10) : 25;
    return this.assetService.enrichUnknown(Math.min(Math.max(l, 1), 100));
  }
}
