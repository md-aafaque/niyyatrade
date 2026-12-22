import { generateExplanations } from './template-engine';
import { DebtRulePlugin } from './plugins/debt-rule.plugin';
import type { FinancialFundamentals } from '../../market-data/acl/market-data.schemas';
import type { RuleSpec } from './interfaces/rule-evaluator.interface';
import type { RuleResult } from './interfaces/rule-result.interface';

const fundamentals = (
  overrides?: Partial<FinancialFundamentals>,
): FinancialFundamentals => ({
  ticker: 'TEST',
  marketCap: 2_000_000_000_000,
  totalAssets: 400_000_000_000,
  totalDebt: 100_000_000_000,
  cashAndEquivalents: null,
  interestIncome: null,
  totalRevenue: null,
  sector: 'Technology',
  industry: null,
  peRatio: null,
  dividendYield: null,
  volume: null,
  week52High: null,
  week52Low: null,
  ...overrides,
});

const spec = (
  s: Partial<RuleSpec> & Pick<RuleSpec, 'ruleId' | 'type'>,
): RuleSpec => ({ name: s.ruleId, description: '', operator: '', ...s });

const result = (
  r: Partial<RuleResult> & Pick<RuleResult, 'ruleId'>,
): RuleResult => ({
  name: r.ruleId,
  passed: true,
  actualValue: '',
  thresholdValue: '',
  explanation: '',
  dataAvailable: true,
  ...r,
});

describe('generateExplanations', () => {
  it('describes the debt ratio the rule actually checked (market cap, not assets)', () => {
    const debt = spec({
      ruleId: 'debt_to_equity',
      type: 'percentage',
      threshold: 33.33,
    });
    const f = fundamentals();
    const evaluated = new DebtRulePlugin().evaluate(f, debt);
    const [explained] = generateExplanations([evaluated], f, {
      debt_to_equity: debt,
    });

    expect(evaluated.actualValue).toBe('5.0%'); // 100B / 2T
    expect(explained.explanation).toContain('market capitalization');
    expect(explained.explanation).toContain('equals 5.0%');
    expect(explained.explanation).not.toContain('total assets');
  });

  it('writes amounts in the trading currency', () => {
    const debt = spec({
      ruleId: 'debt_to_equity',
      type: 'percentage',
      threshold: 33.33,
    });
    const f = fundamentals({
      totalDebt: 47.8e9,
      marketCap: 4.53e12,
      currency: 'INR',
    });
    const evaluated = new DebtRulePlugin().evaluate(f, debt);
    const [explained] = generateExplanations([evaluated], f, {
      debt_to_equity: debt,
    });

    expect(explained.explanation).toContain(
      'Total debt of ₹47.8B divided by market capitalization of ₹4.5T',
    );
  });

  it("quotes the threshold that was applied, including a user's override", () => {
    const overridden = spec({
      ruleId: 'debt_to_equity',
      type: 'percentage',
      threshold: 30,
    });
    const [explained] = generateExplanations(
      [result({ ruleId: 'debt_to_equity' })],
      fundamentals(),
      { debt_to_equity: overridden },
    );
    expect(explained.explanation).toContain('below the 30% threshold');
  });

  it('explains the tobacco and alcohol screen as a company list', () => {
    const [explained] = generateExplanations(
      [result({ ruleId: 'esg_tobacco_alcohol', passed: false })],
      fundamentals({ ticker: 'MO' }),
      {
        esg_tobacco_alcohol: spec({
          ruleId: 'esg_tobacco_alcohol',
          type: 'ticker_list',
          bannedTickers: ['MO'],
        }),
      },
    );
    expect(explained.explanation).toBe(
      "MO is on the framework's list of tobacco and alcohol producers, which the ESG framework excludes.",
    );
  });

  it('explains rules with other IDs (user-built frameworks) by their type', () => {
    const [sector, tickers] = generateExplanations(
      [
        result({ ruleId: 'my_sectors', passed: false }),
        result({ ruleId: 'my_tickers' }),
      ],
      fundamentals({ sector: 'Energy' }),
      {
        my_sectors: spec({
          ruleId: 'my_sectors',
          type: 'sector',
          bannedSectors: ['Energy', 'Utilities'],
        }),
        my_tickers: spec({
          ruleId: 'my_tickers',
          type: 'ticker_list',
          bannedTickers: ['XOM', 'CVX'],
        }),
      },
    );
    expect(sector.explanation).toBe(
      `Company operates in the "Energy" sector, which is on this framework's excluded list (Energy, Utilities).`,
    );
    expect(tickers.explanation).toBe(
      "TEST is not on this framework's list of 2 excluded companies.",
    );
  });

  it("keeps the plugin's explanation when the rule had no data", () => {
    const noData = result({
      ruleId: 'interest_income',
      dataAvailable: false,
      explanation:
        "Interest income or revenue data is unavailable, so this check couldn't run.",
    });
    const [explained] = generateExplanations([noData], fundamentals(), {
      interest_income: spec({
        ruleId: 'interest_income',
        type: 'percentage',
        threshold: 5,
      }),
    });
    expect(explained).toEqual(noData);
  });
});
