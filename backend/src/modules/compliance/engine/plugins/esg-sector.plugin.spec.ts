import { EsgSectorPlugin } from './esg-sector.plugin';
import type { FinancialFundamentals } from '../../../market-data/acl/market-data.schemas';
import type { RuleSpec } from '../interfaces/rule-evaluator.interface';

const fundamentals = (
  overrides?: Partial<FinancialFundamentals>,
): FinancialFundamentals => ({
  ticker: 'TEST',
  marketCap: 1_000_000_000_000,
  totalAssets: 500_000_000_000,
  totalDebt: 100_000_000_000,
  cashAndEquivalents: 50_000_000_000,
  interestIncome: 50_000_000,
  totalRevenue: 1_000_000_000,
  sector: 'Technology',
  industry: 'Software - Infrastructure',
  peRatio: null,
  dividendYield: null,
  volume: null,
  week52High: null,
  week52Low: null,
  currency: 'USD',
  ...overrides,
});

describe('EsgSectorPlugin', () => {
  let plugin: EsgSectorPlugin;
  let rule: RuleSpec;

  beforeEach(() => {
    plugin = new EsgSectorPlugin();
    rule = {
      ruleId: 'esg_weapons',
      name: 'Weapons & Defense',
      description: 'Exclude the aerospace and defense industry',
      type: 'esg_sector',
      operator: 'not_in',
      bannedSectors: ['Aerospace & Defense'],
    };
  });

  it('should return true for canEvaluate when type is esg_sector', () => {
    expect(plugin.canEvaluate(rule)).toBe(true);
  });

  it('should return false for canEvaluate when type is not esg_sector', () => {
    expect(plugin.canEvaluate({ ...rule, type: 'percentage' })).toBe(false);
  });

  it('should fail a banned industry inside a sector that is not banned', () => {
    const result = plugin.evaluate(
      fundamentals({ sector: 'Industrials', industry: 'Aerospace & Defense' }),
      rule,
    );
    expect(result.passed).toBe(false);
    expect(result.actualValue).toBe('Aerospace & Defense');
    expect(result.dataAvailable).toBe(true);
  });

  it('should pass the other industries of the same sector', () => {
    for (const industry of [
      'Integrated Freight & Logistics',
      'Airlines',
      'Farm & Heavy Construction Machinery',
      'Waste Management',
    ]) {
      const result = plugin.evaluate(
        fundamentals({ sector: 'Industrials', industry }),
        rule,
      );
      expect(result.passed).toBe(true);
      expect(result.actualValue).toBe(industry);
      expect(result.dataAvailable).toBe(true);
    }
  });

  it('should still fail a whole sector when the list names one', () => {
    const result = plugin.evaluate(
      fundamentals({ sector: 'Energy', industry: 'Uranium' }),
      { ...rule, bannedSectors: ['Energy'] },
    );
    expect(result.passed).toBe(false);
    expect(result.actualValue).toBe('Energy');
    expect(result.dataAvailable).toBe(true);
  });

  it('should fail a banned sector even when the industry is unknown', () => {
    const result = plugin.evaluate(
      fundamentals({ sector: 'Energy', industry: null }),
      { ...rule, bannedSectors: ['Energy'] },
    );
    expect(result.passed).toBe(false);
    expect(result.dataAvailable).toBe(true);
  });

  it('should report missing data when the industry is unknown', () => {
    const result = plugin.evaluate(
      fundamentals({ sector: 'Industrials', industry: null }),
      rule,
    );
    expect(result.passed).toBe(true);
    expect(result.actualValue).toBe('N/A');
    expect(result.dataAvailable).toBe(false);
  });

  it('should screen by industry when only the sector is missing', () => {
    const result = plugin.evaluate(
      fundamentals({ sector: null, industry: 'Aerospace & Defense' }),
      rule,
    );
    expect(result.passed).toBe(false);
    expect(result.dataAvailable).toBe(true);
  });

  it('should list what it excludes', () => {
    const result = plugin.evaluate(fundamentals(), {
      ...rule,
      bannedSectors: ['Oil & Gas E&P', 'Thermal Coal'],
    });
    expect(result.thresholdValue).toBe('Excluded: Oil & Gas E&P, Thermal Coal');
  });
});
