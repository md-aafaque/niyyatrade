import { Injectable, Inject, Logger, NotFoundException } from '@nestjs/common';
import Redis from 'ioredis';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MarketDataService } from '../market-data/market-data.service';
import type {
  IRuleEvaluator,
  RuleSpec,
} from './engine/interfaces/rule-evaluator.interface';
import type { RuleResult } from './engine/interfaces/rule-result.interface';
import type {
  EvaluationReport,
  DataCoverage,
} from './engine/interfaces/evaluation-report.interface';
import type { FinancialFundamentals } from '../market-data/acl/market-data.schemas';
import { generateExplanations } from './engine/template-engine';
import { computeVerdict } from './engine/verdict';

const CACHE_TTL_EVALUATION = 86400;
// Reports short of data are rechecked sooner: the gap may be a transient
// upstream miss, and fundamentals stay cached, so a recheck is cheap.
const CACHE_TTL_INSUFFICIENT = 600;
// Bump when verdict inputs change meaning, so cached reports don't outlive it.
// v2: reports can be INSUFFICIENT_DATA (no more pass-when-data-is-missing).
// v3: Yahoo works without a crumb; interest is compared with same-quarter revenue.
// v4: INSUFFICIENT_DATA reports are no longer cached for a day.
// v5: debt and market cap are in one currency, and market cap stays the
//     debt base even when debt exceeds it.
const CACHE_PREFIX = 'compliance:eval:v5';

export const PREVIEW_FRAMEWORK_ID = 'preview';

interface ResolvedFramework {
  id: string;
  slug: string;
  name: string;
  defaultRules: unknown;
  ownerId: string | null;
  updatedAt: Date;
}

interface UserAdjustments {
  overrides: Record<string, number> | null;
  excludedTickers: string[] | null;
}

@Injectable()
export class ComplianceService {
  private readonly logger = new Logger(ComplianceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly marketDataService: MarketDataService,
    @Inject('REDIS_CLIENT')
    private readonly redis: Redis,
    @Inject('COMPLIANCE_RULE_PLUGINS')
    private readonly plugins: IRuleEvaluator[],
  ) {}

  private async cacheGet<T>(key: string): Promise<T | null> {
    try {
      const cached = await this.redis.get(key);
      return cached ? (JSON.parse(cached) as T) : null;
    } catch (err) {
      this.logger.warn(
        `Redis get failed for key ${key}: ${(err as Error).message}`,
      );
      return null;
    }
  }

  private async cacheSet(
    key: string,
    ttl: number,
    data: unknown,
  ): Promise<void> {
    try {
      await this.redis.setex(key, ttl, JSON.stringify(data));
    } catch (err) {
      this.logger.warn(
        `Redis set failed for key ${key}: ${(err as Error).message}`,
      );
    }
  }

  async invalidateUserCache(
    userId: string,
    frameworkId: string,
  ): Promise<void> {
    try {
      // SCAN (not KEYS) — KEYS blocks the Redis event loop on large keyspaces.
      const pattern = `${CACHE_PREFIX}:*:${frameworkId}:*:${userId}`;
      const found: string[] = [];
      let cursor = '0';
      do {
        const [next, batch] = await this.redis.scan(
          cursor,
          'MATCH',
          pattern,
          'COUNT',
          100,
        );
        cursor = next;
        found.push(...batch);
        // Cap a single invalidation pass to avoid runaway deletes
        if (found.length >= 5000) break;
      } while (cursor !== '0');
      if (found.length > 0) {
        // DEL in chunks to stay under arg limits
        for (let i = 0; i < found.length; i += 500) {
          await this.redis.del(...found.slice(i, i + 500));
        }
        this.logger.log(
          `Invalidated ${found.length} compliance cache entries for user=${userId} framework=${frameworkId}`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Failed to invalidate compliance cache: ${(err as Error).message}`,
      );
    }
  }

  async evaluate(
    ticker: string,
    frameworkId?: string,
    userId?: string,
  ): Promise<EvaluationReport> {
    const [fundamentals, framework] = await Promise.all([
      this.marketDataService.getFundamentals(ticker),
      this.resolveFramework(frameworkId, userId),
    ]);

    // updatedAt in the key: editing a framework's rules (seed sync, or a
    // user editing their own framework) must never serve a stale report.
    const cacheKey = `${CACHE_PREFIX}:${ticker.toUpperCase()}:${framework.id}:${framework.updatedAt.getTime()}:${userId ?? 'anon'}`;

    const cached = await this.cacheGet<EvaluationReport>(cacheKey);
    if (cached) return cached;

    const { rules } = framework.defaultRules as {
      rules: Record<string, RuleSpec>;
    };
    const adjustments = userId
      ? await this.userAdjustments(userId, framework.id)
      : { overrides: null, excludedTickers: null };

    const report = this.buildReport(
      ticker,
      framework.id,
      fundamentals,
      rules,
      adjustments,
    );

    await this.cacheSet(
      cacheKey,
      report.verdict === 'INSUFFICIENT_DATA'
        ? CACHE_TTL_INSUFFICIENT
        : CACHE_TTL_EVALUATION,
      report,
    );

    if (userId) {
      try {
        await this.prisma.asset.upsert({
          where: { ticker: ticker.toUpperCase() },
          create: {
            ticker: ticker.toUpperCase(),
            name: ticker.toUpperCase(),
            sector: fundamentals.sector ?? 'Other',
            industry: fundamentals.industry,
          },
          update: {},
        });
        await this.prisma.complianceAudit.create({
          data: {
            userId,
            assetTicker: ticker.toUpperCase(),
            frameworkId: framework.id,
            verdict: report.verdict,
            rules: JSON.parse(
              JSON.stringify(report.rules),
            ) as Prisma.InputJsonValue,
          },
        });
      } catch (err) {
        this.logger.warn(
          `Failed to save compliance audit: ${(err as Error).message}`,
        );
      }
    }

    return report;
  }

  /**
   * Evaluates rules that aren't saved yet (the framework builder's preview)
   * through the same engine. Nothing is cached or audited.
   */
  async preview(
    ticker: string,
    rules: Record<string, RuleSpec>,
  ): Promise<EvaluationReport> {
    const fundamentals = await this.marketDataService.getFundamentals(ticker);
    return this.buildReport(ticker, PREVIEW_FRAMEWORK_ID, fundamentals, rules, {
      overrides: null,
      excludedTickers: null,
    });
  }

  /** Built-in frameworks, plus the caller's own custom ones. */
  async listFrameworks(userId?: string) {
    const frameworks = await this.prisma.framework.findMany({
      where: userId
        ? { OR: [{ ownerId: null }, { ownerId: userId }] }
        : { ownerId: null },
      select: {
        id: true,
        slug: true,
        name: true,
        defaultRules: true,
        ownerId: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return frameworks.map(({ ownerId, ...f }) => ({
      ...f,
      isCustom: ownerId !== null,
    }));
  }

  private async userAdjustments(
    userId: string,
    frameworkId: string,
  ): Promise<UserAdjustments> {
    const userOverride = await this.prisma.frameworkOverride.findUnique({
      where: { userId_frameworkId: { userId, frameworkId } },
    });
    if (!userOverride) return { overrides: null, excludedTickers: null };

    const raw = userOverride.customThresholds as Record<string, unknown>;
    const excluded = raw['__excludedTickers'];
    const { __excludedTickers: _ignored, ...rest } = raw;
    void _ignored;
    return {
      overrides: rest as Record<string, number>,
      excludedTickers: Array.isArray(excluded)
        ? excluded.map((t) => String(t).toUpperCase())
        : null,
    };
  }

  private buildReport(
    ticker: string,
    frameworkId: string,
    fundamentals: FinancialFundamentals,
    rules: Record<string, RuleSpec>,
    { overrides, excludedTickers }: UserAdjustments,
  ): EvaluationReport {
    const ruleResults: RuleResult[] = [];
    // The specs each rule was actually evaluated with (overrides merged in);
    // explanations and the verdict must describe these, not the defaults.
    const appliedSpecs: Record<string, RuleSpec> = {};
    for (const [ruleId, spec] of Object.entries(rules)) {
      let mergedSpec =
        overrides && overrides[ruleId] != null
          ? { ...spec, threshold: overrides[ruleId], ruleId }
          : { ...spec, ruleId };

      if (
        excludedTickers &&
        spec.type === 'ticker_list' &&
        spec.bannedTickers
      ) {
        mergedSpec = {
          ...mergedSpec,
          bannedTickers: spec.bannedTickers.filter(
            (t) => !excludedTickers.includes(t.toUpperCase()),
          ),
        };
      }

      const plugin = this.plugins.find((p) => p.canEvaluate(mergedSpec));
      if (!plugin) {
        this.logger.warn(`No plugin found for rule: ${ruleId}`);
        continue;
      }

      appliedSpecs[ruleId] = mergedSpec;
      ruleResults.push(plugin.evaluate(fundamentals, mergedSpec));
    }

    const enrichedResults = generateExplanations(
      ruleResults,
      fundamentals,
      appliedSpecs,
    );

    const totalRules = enrichedResults.length;
    const withData = enrichedResults.filter((r) => r.dataAvailable).length;
    const dataCoverage: DataCoverage = {
      total: totalRules,
      withData,
      withoutData: totalRules - withData,
      percentage:
        totalRules > 0 ? Math.round((withData / totalRules) * 100) : 0,
    };

    return {
      assetId: ticker.toUpperCase(),
      frameworkId,
      verdict: computeVerdict(enrichedResults, appliedSpecs),
      rules: enrichedResults,
      dataCoverage,
    };
  }

  /**
   * Finds a framework by id or slug. A custom framework is private to its
   * owner: anyone else gets the same 404 as for a framework that doesn't
   * exist, so ids can't be probed.
   */
  private async resolveFramework(
    frameworkId?: string,
    userId?: string,
  ): Promise<ResolvedFramework> {
    if (!frameworkId) {
      const framework = await this.prisma.framework.findFirst({
        where: { slug: 'esg' },
      });
      if (!framework) {
        throw new NotFoundException('No default framework found');
      }
      return framework;
    }

    let framework: ResolvedFramework | null = null;
    try {
      framework = await this.prisma.framework.findUnique({
        where: { id: frameworkId },
      });
    } catch {
      // not a valid UUID, try slug
    }
    if (!framework) {
      framework = await this.prisma.framework.findFirst({
        where: { slug: frameworkId },
      });
    }
    if (!framework || (framework.ownerId && framework.ownerId !== userId)) {
      throw new NotFoundException(`Framework ${frameworkId} not found`);
    }
    return framework;
  }
}
