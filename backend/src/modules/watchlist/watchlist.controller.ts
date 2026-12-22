import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WatchlistService } from './watchlist.service';
import { AddTickerDto } from './dto/add-ticker.dto';
import { WatchlistComplianceQueryDto } from './dto/watchlist-compliance-query.dto';

@Controller('watchlist')
@UseGuards(JwtAuthGuard)
export class WatchlistController {
  constructor(private readonly watchlistService: WatchlistService) {}

  @Get()
  async getWatchlist(@Request() req: { user: { sub: string } }) {
    return this.watchlistService.getWatchlist(req.user.sub);
  }

  /** Every watched ticker's verdict under the given frameworks, in one call. */
  @Get('compliance')
  async getCompliance(
    @Request() req: { user: { sub: string } },
    @Query() query: WatchlistComplianceQueryDto,
  ) {
    const frameworks = query.frameworks ? query.frameworks.split(',') : [];
    return this.watchlistService.getCompliance(req.user.sub, frameworks);
  }

  @Post()
  async addTicker(
    @Request() req: { user: { sub: string } },
    @Body() body: AddTickerDto,
  ) {
    return this.watchlistService.addTicker(req.user.sub, body.ticker);
  }

  @Delete(':ticker')
  async removeTicker(
    @Request() req: { user: { sub: string } },
    @Param('ticker') ticker: string,
  ) {
    return this.watchlistService.removeTicker(req.user.sub, ticker);
  }
}
