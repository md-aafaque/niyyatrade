import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { Inject } from '@nestjs/common';
import Redis from 'ioredis';

const FIXED_RATES_USD_BASE: Record<string, number> = {
  USD: 1,
  INR: 100, // user requested constant fallback: $1 = ₹100
  GBP: 0.8,
  EUR: 0.92,
  AED: 3.67,
  SAR: 3.75,
};

const SUPPORTED_CURRENCIES = Object.keys(FIXED_RATES_USD_BASE);
const REDIS_KEY_LATEST = 'fx:latest';
const REDIS_KEY_DAILY_PREFIX = 'fx:daily:';
const FETCH_TIMEOUT_MS = 10000;
const FETCH_URL = 'https://api.exchangerate-api.com/v4/latest/USD';

export interface FxSnapshot {
  date: string; // YYYY-MM-DD IST
  base: string;
  rates: Record<string, number>;
  source: string;
  fetchedAt: string;
}

@Injectable()
export class FxService implements OnModuleInit {
  private readonly logger = new Logger(FxService.name);
  private memoryRates: Record<string, number> | null = null;
  private memoryDate: string | null = null;
  private memorySource = 'fixed';
  private lastRefreshAttempt = 0;

  /** After a refresh attempt, how long to keep serving stored rates before retrying the API. */
  static readonly REFRESH_RETRY_MS = 60 * 60_000;

  constructor(
    private readonly prisma: PrismaService,
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
  ) {}

  onModuleInit() {
    // Deferred: ensureDailyRates() can hit network (10s timeout) + Redis + DB.
    // Must not block HTTP listen on cold boot — warm in background.
    setImmediate(() => {
      void this.ensureDailyRates().catch((err) => {
        this.logger.warn(
          `FxService init failed: ${(err as Error).message} — using fixed rates`,
        );
      });
    });
  }

  // Daily at 00:00 IST (18:30 UTC)
  @Cron('30 18 * * *')
  async handleDailyCron() {
    this.logger.log('Running daily FX refresh cron');
    try {
      await this.refreshDailyRates();
    } catch (err) {
      this.logger.error(`Daily FX cron failed: ${(err as Error).message}`);
    }
  }

  private getTodayIstDate(): string {
    // YYYY-MM-DD in Asia/Kolkata
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }

  private async fetchFromApi(): Promise<{
    rates: Record<string, number>;
    source: string;
  }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(FETCH_URL, { signal: controller.signal });
      if (!res.ok) throw new Error(`FX API HTTP ${res.status}`);
      const data = (await res.json()) as {
        base: string;
        rates: Record<string, number>;
      };
      if (!data.rates || typeof data.rates !== 'object')
        throw new Error('Invalid FX API response');
      // Keep every rate, not only the account currencies: company statements
      // come in many more (TWD, JPY, CNY…), and market data converts them.
      const rates: Record<string, number> = {};
      for (const [cur, v] of Object.entries(data.rates)) {
        if (/^[A-Z]{3}$/.test(cur) && typeof v === 'number' && v > 0) {
          rates[cur] = v;
        }
      }
      rates.USD = 1;
      // The account currencies must always be there.
      for (const cur of SUPPORTED_CURRENCIES) {
        if (!(cur in rates)) rates[cur] = FIXED_RATES_USD_BASE[cur];
      }
      return { rates, source: 'exchangerate-api' };
    } finally {
      clearTimeout(timeout);
    }
  }

  private async saveSnapshot(
    date: string,
    rates: Record<string, number>,
    source: string,
  ) {
    const snapshot: FxSnapshot = {
      date,
      base: 'USD',
      rates,
      source,
      fetchedAt: new Date().toISOString(),
    };
    // Redis: latest + daily
    try {
      await this.redis.set(
        REDIS_KEY_LATEST,
        JSON.stringify(snapshot),
        'EX',
        36 * 3600,
      );
      await this.redis.set(
        `${REDIS_KEY_DAILY_PREFIX}${date}`,
        JSON.stringify(snapshot),
        'EX',
        48 * 3600,
      );
    } catch (err) {
      this.logger.warn(`Redis FX cache set failed: ${(err as Error).message}`);
    }
    // DB: upsert
    try {
      await this.prisma.fxDailyRate.upsert({
        where: { date: new Date(date) },
        update: {
          rates: rates,
          source,
          fetchedAt: new Date(),
        },
        create: {
          date: new Date(date),
          base: 'USD',
          rates: rates,
          source,
        },
      });
    } catch (err) {
      this.logger.warn(`DB FX upsert failed: ${(err as Error).message}`);
    }
    this.memoryRates = rates;
    this.memoryDate = date;
    this.memorySource = source;
  }

  async refreshDailyRates(): Promise<FxSnapshot> {
    const today = this.getTodayIstDate();
    try {
      const { rates, source } = await this.fetchFromApi();
      await this.saveSnapshot(today, rates, source);
      const accountRates = SUPPORTED_CURRENCIES.map(
        (cur) => `${cur}=${rates[cur]}`,
      ).join(' ');
      this.logger.log(
        `FX rates refreshed for ${today} from ${source}: ${Object.keys(rates).length} currencies (${accountRates})`,
      );
      return {
        date: today,
        base: 'USD',
        rates,
        source,
        fetchedAt: new Date().toISOString(),
      };
    } catch (err) {
      this.logger.warn(
        `FX API failed for ${today}: ${(err as Error).message} — trying cache/DB/fixed`,
      );
      // Try to load existing snapshot for today from DB/Redis, else fallback to fixed
      const existing = await this.loadSnapshot(today);
      if (existing) {
        this.memoryRates = existing.rates;
        this.memoryDate = existing.date;
        this.memorySource = existing.source;
        return existing;
      }
      // Fallback to fixed
      await this.saveSnapshot(today, FIXED_RATES_USD_BASE, 'fixed-fallback');
      return {
        date: today,
        base: 'USD',
        rates: FIXED_RATES_USD_BASE,
        source: 'fixed-fallback',
        fetchedAt: new Date().toISOString(),
      };
    }
  }

  private async loadSnapshot(date: string): Promise<FxSnapshot | null> {
    // Try Redis daily
    try {
      const raw = await this.redis.get(`${REDIS_KEY_DAILY_PREFIX}${date}`);
      if (raw) return JSON.parse(raw) as FxSnapshot;
    } catch {
      // ignore
    }
    // Try Redis latest
    try {
      const raw = await this.redis.get(REDIS_KEY_LATEST);
      if (raw) {
        const snap = JSON.parse(raw) as FxSnapshot;
        // Use latest if it's today or recent
        if (snap.date === date) return snap;
        // If latest is recent (within 2 days), use it as stale
        const latestTime = new Date(snap.fetchedAt).getTime();
        if (Date.now() - latestTime < 48 * 3600 * 1000) return snap;
      }
    } catch {
      // ignore
    }
    // Try DB for today
    try {
      const row = await this.prisma.fxDailyRate.findUnique({
        where: { date: new Date(date) },
      });
      if (row) {
        return {
          date,
          base: row.base,
          rates: row.rates as unknown as Record<string, number>,
          source: row.source,
          fetchedAt: row.fetchedAt.toISOString(),
        };
      }
      // Try latest DB row
      const latest = await this.prisma.fxDailyRate.findFirst({
        orderBy: { date: 'desc' },
      });
      if (latest) {
        return {
          date: latest.date.toISOString().split('T')[0],
          base: latest.base,
          rates: latest.rates as unknown as Record<string, number>,
          source: latest.source,
          fetchedAt: latest.fetchedAt.toISOString(),
        };
      }
    } catch (err) {
      this.logger.warn(`DB FX load failed: ${(err as Error).message}`);
    }
    return null;
  }

  /**
   * Today's rates from the API. A fixed fallback, an earlier day's rates, or
   * rates for the account currencies alone (stored before every rate was
   * kept) are stale.
   */
  private isFresh(
    date: string | null,
    source: string,
    today: string,
    rates: Record<string, number>,
  ): boolean {
    return (
      date === today &&
      source !== 'fixed-fallback' &&
      Object.keys(rates).length > SUPPORTED_CURRENCIES.length
    );
  }

  async ensureDailyRates(): Promise<FxSnapshot> {
    const today = this.getTodayIstDate();
    const retryDue =
      Date.now() - this.lastRefreshAttempt >= FxService.REFRESH_RETRY_MS;
    // Memory fast path: today's rates, or stale ones whose refresh was tried
    // within the hour (the API was failing).
    if (
      this.memoryRates &&
      (this.isFresh(
        this.memoryDate,
        this.memorySource,
        today,
        this.memoryRates,
      ) ||
        !retryDue)
    ) {
      return {
        date: this.memoryDate ?? today,
        base: 'USD',
        rates: this.memoryRates,
        source: this.memorySource,
        fetchedAt: new Date().toISOString(),
      };
    }
    const cached = await this.loadSnapshot(today);
    if (
      cached &&
      (this.isFresh(cached.date, cached.source, today, cached.rates) ||
        !retryDue)
    ) {
      this.memoryRates = cached.rates;
      this.memoryDate = cached.date;
      this.memorySource = cached.source;
      return cached;
    }
    // Nothing stored, or only an earlier day's (or fixed) rates: fetch today's.
    // The midnight cron alone can't keep rates current on free hosting, where
    // the instance sleeps; refreshDailyRates falls back to the stored rates if
    // the API fails.
    this.lastRefreshAttempt = Date.now();
    return this.refreshDailyRates();
  }

  async getSnapshot(): Promise<FxSnapshot> {
    return this.ensureDailyRates();
  }

  async getRate(from: string, to: string): Promise<number> {
    const f = from.toUpperCase();
    const t = to.toUpperCase();
    if (f === t) return 1;
    const snap = await this.ensureDailyRates();
    const rates = snap.rates;
    // rates are USD base: rates[USD]=1, rates[INR]=100 etc.
    const fromRate = rates[f];
    const toRate = rates[t];
    if (
      typeof fromRate === 'number' &&
      typeof toRate === 'number' &&
      fromRate > 0
    ) {
      return toRate / fromRate;
    }
    // Fallback to fixed
    const fixedFrom = FIXED_RATES_USD_BASE[f];
    const fixedTo = FIXED_RATES_USD_BASE[t];
    if (typeof fixedFrom === 'number' && typeof fixedTo === 'number') {
      this.logger.warn(
        `FX rate missing for ${f}/${t} in snapshot, using fixed fallback`,
      );
      return fixedTo / fixedFrom;
    }
    throw new Error(`FX rate not available for ${f}/${t}`);
  }

  async convertCents(cents: number, from: string, to: string): Promise<number> {
    const rate = await this.getRate(from, to);
    return Math.round(cents * rate);
  }

  // Sync version for when rates already loaded (avoid async in hot path if memory present)
  getRateSync(from: string, to: string): number {
    const f = from.toUpperCase();
    const t = to.toUpperCase();
    if (f === t) return 1;
    const rates = this.memoryRates ?? FIXED_RATES_USD_BASE;
    const fromRate = rates[f];
    const toRate = rates[t];
    if (
      typeof fromRate === 'number' &&
      typeof toRate === 'number' &&
      fromRate > 0
    ) {
      return toRate / fromRate;
    }
    const fixedFrom = FIXED_RATES_USD_BASE[f];
    const fixedTo = FIXED_RATES_USD_BASE[t];
    if (typeof fixedFrom === 'number' && typeof fixedTo === 'number')
      return fixedTo / fixedFrom;
    return 1;
  }
}
