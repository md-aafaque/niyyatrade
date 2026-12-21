/* eslint-disable @typescript-eslint/no-unsafe-assignment -- Jest asymmetric matchers (expect.objectContaining) are typed any */
import { NotFoundException } from '@nestjs/common';
import type Redis from 'ioredis';
import { ComplianceService } from './compliance.service';
import { SectorRulePlugin } from './engine/plugins/sector-rule.plugin';
import { DebtRulePlugin } from './engine/plugins/debt-rule.plugin';
import { InterestRulePlugin } from './engine/plugins/interest-rule.plugin';
import { EsgSectorPlugin } from './engine/plugins/esg-sector.plugin';
import { EsgInsufficientDataPlugin } from './engine/plugins/esg-insufficient-data.plugin';
import { TickerListRulePlugin } from './engine/plugins/ticker-list-rule.plugin';
import {
  customFrameworkSchema,
  toEngineRules,
} from './custom/custom-framework.schema';
import type { PrismaService } from '../prisma/prisma.service';
import type { MarketDataService } from '../market-data/market-data.service';
import type { FinancialFundamentals } from '../market-data/acl/market-data.schemas';

const OWNER = '11111111-1111-4111-8111-111111111111';
const STRANGER = '33333333-3333-4333-8333-333333333333';

const altria: FinancialFundamentals = {
  ticker: 'MO',
  marketCap: 100_000_000_000,
  totalAssets: 35_000_000_000,
  totalDebt: 26_000_000_000,
  cashAndEquivalents: null,
  interestIncome: null,
  totalRevenue: 20_000_000_000,
  sector: 'Consumer Defensive',
  industry: 'Tobacco',
  peRatio: null,
  dividendYield: null,
  volume: null,
  week52High: null,
  week52Low: null,
};

const customRules = toEngineRules(
  customFrameworkSchema.parse({
    name: 'No tobacco, low debt',
    rules: {
      sector_screen: { bannedSectors: ['Tobacco'] },
      debt_to_equity: { threshold: 30 },
    },
  }).rules,
);

const customFramework = {
  id: '22222222-2222-4222-8222-222222222222',
  slug: 'custom-abc',
  name: 'No tobacco, low debt',
  defaultRules: { rules: customRules },
  ownerId: OWNER,
  updatedAt: new Date('2026-12-22T00:00:00Z'),
};

function setup() {
  const prisma = {
    framework: {
      findUnique: jest.fn().mockResolvedValue(customFramework),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    frameworkOverride: { findUnique: jest.fn().mockResolvedValue(null) },
    asset: { upsert: jest.fn().mockResolvedValue({}) },
    complianceAudit: { create: jest.fn().mockResolvedValue({}) },
  };
  const redis = {
    get: jest.fn().mockResolvedValue(null),
    setex: jest.fn().mockResolvedValue('OK'),
  };
  const marketData = {
    getFundamentals: jest.fn().mockResolvedValue(altria),
  };
  const service = new ComplianceService(
    prisma as unknown as PrismaService,
    marketData as unknown as MarketDataService,
    redis as unknown as Redis,
    [
      new SectorRulePlugin(),
      new DebtRulePlugin(),
      new InterestRulePlugin(),
      new EsgSectorPlugin(),
      new EsgInsufficientDataPlugin(),
      new TickerListRulePlugin(),
    ],
  );
  return { prisma, redis, marketData, service };
}

describe('ComplianceService with custom frameworks', () => {
  it("evaluates the owner's framework through the engine and audits it", async () => {
    const { prisma, service } = setup();
    const report = await service.evaluate('MO', customFramework.id, OWNER);

    expect(report.verdict).toBe('NON_COMPLIANT');
    const sector = report.rules.find((r) => r.ruleId === 'sector_screen');
    expect(sector).toMatchObject({ passed: false, actualValue: 'Tobacco' });
    const debt = report.rules.find((r) => r.ruleId === 'debt_to_equity');
    expect(debt).toMatchObject({ passed: true, actualValue: '26.0%' });

    expect(prisma.complianceAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: OWNER,
        frameworkId: customFramework.id,
        verdict: 'NON_COMPLIANT',
      }),
    });
  });

  it('hides a custom framework from everyone but its owner', async () => {
    const { prisma, service } = setup();
    await expect(
      service.evaluate('MO', customFramework.id, STRANGER),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.evaluate('MO', customFramework.id),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.complianceAudit.create).not.toHaveBeenCalled();
  });

  it('still evaluates built-in frameworks for anyone', async () => {
    const { prisma, service } = setup();
    prisma.framework.findUnique.mockResolvedValue({
      ...customFramework,
      slug: 'built-in',
      ownerId: null,
    });
    const report = await service.evaluate('MO', customFramework.id);
    expect(report.verdict).toBe('NON_COMPLIANT');
  });

  it('caches decisive reports for a day and reports short of data for 10 minutes', async () => {
    const { redis, marketData, service } = setup();
    await service.evaluate('MO', customFramework.id, OWNER);
    expect(redis.setex).toHaveBeenLastCalledWith(
      expect.stringContaining(':MO:'),
      86400,
      expect.any(String),
    );

    marketData.getFundamentals.mockResolvedValue({
      ...altria,
      ticker: 'DEO',
      sector: null,
      industry: null,
      totalDebt: null,
    });
    const report = await service.evaluate('DEO', customFramework.id, OWNER);
    expect(report.verdict).toBe('INSUFFICIENT_DATA');
    expect(redis.setex).toHaveBeenLastCalledWith(
      expect.stringContaining(':DEO:'),
      600,
      expect.any(String),
    );
  });

  it('previews unsaved rules without caching or auditing', async () => {
    const { prisma, redis, service } = setup();
    const report = await service.preview('MO', {
      debt_to_equity: customRules.debt_to_equity,
    });
    expect(report.verdict).toBe('COMPLIANT');
    expect(report.frameworkId).toBe('preview');
    expect(redis.setex).not.toHaveBeenCalled();
    expect(prisma.complianceAudit.create).not.toHaveBeenCalled();
  });

  it("lists built-ins plus the caller's own frameworks, flagged as custom", async () => {
    const { prisma, service } = setup();
    prisma.framework.findMany.mockResolvedValue([
      { id: 'a', slug: 'esg', name: 'ESG', defaultRules: {}, ownerId: null },
      {
        id: 'b',
        slug: 'custom-b',
        name: 'Mine',
        defaultRules: {},
        ownerId: OWNER,
      },
    ]);
    const list = await service.listFrameworks(OWNER);

    expect(prisma.framework.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ ownerId: null }, { ownerId: OWNER }] },
      }),
    );
    expect(list.map((f) => f.isCustom)).toEqual([false, true]);
    expect(list[1]).not.toHaveProperty('ownerId');
  });
});
