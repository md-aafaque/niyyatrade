import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MarketDataService } from '../market-data/market-data.service';
import { ComplianceService } from '../compliance/compliance.service';
import type { Verdict } from '../compliance/engine/interfaces/evaluation-report.interface';

/** Evaluations worked out at once, so a long watchlist can't burst Yahoo. */
const COMPLIANCE_CONCURRENCY = 4;

export interface WatchlistCompliance {
  /**
   * Per watched ticker, the verdict under each framework asked for, keyed by
   * the slug or id as given; null when that one couldn't be evaluated.
   */
  items: Array<{ ticker: string; verdicts: Record<string, Verdict | null> }>;
}

@Injectable()
export class WatchlistService {
  private readonly logger = new Logger(WatchlistService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly marketData: MarketDataService,
    private readonly compliance: ComplianceService,
  ) {}

  private async ensureWatchlist(userId: string) {
    let watchlist = await this.prisma.watchlist.findFirst({
      where: { userId },
    });
    if (!watchlist) {
      watchlist = await this.prisma.watchlist.create({
        data: { userId, name: 'Default' },
      });
    }
    return watchlist;
  }

  private async ensureAssetExists(ticker: string) {
    const upper = ticker.toUpperCase();
    const existing = await this.prisma.asset.findUnique({
      where: { ticker: upper },
    });
    if (existing) return existing;

    let name = upper;
    let sector = 'Other';
    try {
      const fundamentals = await this.marketData.getFundamentals(upper);
      sector = fundamentals.sector ?? 'Other';
      name = fundamentals.industry ?? upper;
    } catch {
      this.logger.warn(
        `Failed to fetch fundamentals for ${upper}, using defaults`,
      );
    }

    return this.prisma.asset.upsert({
      where: { ticker: upper },
      create: { ticker: upper, name, sector },
      update: {},
    });
  }

  async getWatchlist(userId: string) {
    const watchlist = await this.ensureWatchlist(userId);

    const items = await this.prisma.watchlistItem.findMany({
      where: { watchlistId: watchlist.id },
      include: {
        asset: {
          select: { ticker: true, name: true, sector: true },
        },
      },
      orderBy: { addedAt: 'desc' },
    });

    return items.map((item) => ({
      id: item.id,
      ticker: item.asset.ticker,
      name: item.asset.name,
      sector: item.asset.sector,
      addedAt: item.addedAt,
    }));
  }

  /**
   * Verdicts for the whole watchlist in one request (the page used to need
   * one per ticker), under the frameworks the user has selected, or their
   * active framework when none is given. Reports come from the compliance
   * cache when it is warm. A ticker that can't be evaluated gets null
   * rather than failing the list.
   */
  async getCompliance(
    userId: string,
    frameworks: string[],
  ): Promise<WatchlistCompliance> {
    const watched = await this.getWatchlist(userId);
    let ids = [...new Set(frameworks)];
    if (ids.length === 0) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { activeFrameworkId: true },
      });
      if (user?.activeFrameworkId) ids = [user.activeFrameworkId];
    }

    const verdicts = new Map<string, Record<string, Verdict | null>>(
      watched.map((w) => [w.ticker, {}]),
    );
    const pairs = watched.flatMap((w) =>
      ids.map((framework) => ({ ticker: w.ticker, framework })),
    );
    for (let i = 0; i < pairs.length; i += COMPLIANCE_CONCURRENCY) {
      const chunk = pairs.slice(i, i + COMPLIANCE_CONCURRENCY);
      const settled = await Promise.allSettled(
        chunk.map((p) =>
          this.compliance.evaluate(p.ticker, p.framework, userId),
        ),
      );
      settled.forEach((result, k) => {
        const { ticker, framework } = chunk[k];
        const row = verdicts.get(ticker);
        if (!row) return;
        if (result.status === 'fulfilled') {
          row[framework] = result.value.verdict;
        } else {
          row[framework] = null;
          this.logger.warn(
            `Watchlist compliance for ${ticker} under ${framework} failed: ${(result.reason as Error)?.message ?? result.reason}`,
          );
        }
      });
    }

    return {
      items: watched.map((w) => ({
        ticker: w.ticker,
        verdicts: verdicts.get(w.ticker) ?? {},
      })),
    };
  }

  async addTicker(userId: string, ticker: string) {
    const watchlist = await this.ensureWatchlist(userId);

    const asset = await this.ensureAssetExists(ticker);
    if (!asset) {
      throw new NotFoundException(`Asset ${ticker} not found`);
    }

    const existing = await this.prisma.watchlistItem.findUnique({
      where: {
        watchlistId_assetTicker: {
          watchlistId: watchlist.id,
          assetTicker: ticker.toUpperCase(),
        },
      },
    });
    if (existing) {
      throw new ConflictException(`${ticker} is already in your watchlist`);
    }

    const item = await this.prisma.watchlistItem.create({
      data: {
        watchlistId: watchlist.id,
        assetTicker: ticker.toUpperCase(),
      },
      include: {
        asset: { select: { ticker: true, name: true, sector: true } },
      },
    });

    return {
      id: item.id,
      ticker: item.asset.ticker,
      name: item.asset.name,
      sector: item.asset.sector,
      addedAt: item.addedAt,
    };
  }

  async removeTicker(userId: string, ticker: string) {
    const watchlist = await this.ensureWatchlist(userId);

    const item = await this.prisma.watchlistItem.findUnique({
      where: {
        watchlistId_assetTicker: {
          watchlistId: watchlist.id,
          assetTicker: ticker.toUpperCase(),
        },
      },
    });
    if (!item) {
      throw new NotFoundException(`${ticker} not found in your watchlist`);
    }

    await this.prisma.watchlistItem.delete({ where: { id: item.id } });
  }
}
