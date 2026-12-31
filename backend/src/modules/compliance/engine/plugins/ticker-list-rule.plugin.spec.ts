import { TickerListRulePlugin } from './ticker-list-rule.plugin';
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
  industry: 'Test Industry',
  peRatio: null,
  dividendYield: null,
  volume: null,
  week52High: null,
  week52Low: null,
  currency: 'USD',
  ...overrides,
});

describe('TickerListRulePlugin', () => {
  let plugin: TickerListRulePlugin;
  let rule: RuleSpec;

  beforeEach(() => {
    plugin = new TickerListRulePlugin();
    rule = {
      ruleId: 'excluded_companies',
      name: 'Excluded Companies',
      description: 'Companies the framework excludes by name',
      type: 'ticker_list',
      operator: 'not_in',
      bannedTickers: ['MO', 'pm', 'BTI'],
    };
  });

  it('should return true for canEvaluate when type is ticker_list', () => {
    expect(plugin.canEvaluate(rule)).toBe(true);
  });

  it('should return false for canEvaluate when type is not ticker_list', () => {
    expect(plugin.canEvaluate({ ...rule, type: 'sector' })).toBe(false);
  });

  it('should fail a listed company', () => {
    const result = plugin.evaluate(fundamentals({ ticker: 'MO' }), rule);
    expect(result.passed).toBe(false);
    expect(result.actualValue).toBe('MO');
    expect(result.thresholdValue).toBe('Not in: 3 flagged companies');
    expect(result.dataAvailable).toBe(true);
  });

  it('should match tickers regardless of case', () => {
    expect(plugin.evaluate(fundamentals({ ticker: 'PM' }), rule).passed).toBe(
      false,
    );
    expect(plugin.evaluate(fundamentals({ ticker: 'bti' }), rule).passed).toBe(
      false,
    );
  });

  it('should pass a company that is not listed', () => {
    const result = plugin.evaluate(fundamentals({ ticker: 'MSFT' }), rule);
    expect(result.passed).toBe(true);
    expect(result.actualValue).toBe('MSFT');
    expect(result.dataAvailable).toBe(true);
  });

  it('should pass with dataAvailable=false when the ticker is missing', () => {
    const result = plugin.evaluate(fundamentals({ ticker: '' }), rule);
    expect(result.passed).toBe(true);
    expect(result.actualValue).toBe('N/A');
    expect(result.dataAvailable).toBe(false);
  });

  it('should pass every company when the list is empty', () => {
    const result = plugin.evaluate(fundamentals({ ticker: 'MO' }), {
      ...rule,
      bannedTickers: [],
    });
    expect(result.passed).toBe(true);
    expect(result.thresholdValue).toBe('Not in: 0 flagged companies');
  });
});
