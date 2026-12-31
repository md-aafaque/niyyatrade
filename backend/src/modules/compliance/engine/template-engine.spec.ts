import { generateExplanations } from './template-engine';
import { DebtRulePlugin } from './plugins/debt-rule.plugin';
import { EsgSectorPlugin } from './plugins/esg-sector.plugin';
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
  currency: 'USD',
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

  describe('ESG screens', () => {
    const weapons = spec({
      ruleId: 'esg_weapons',
      type: 'esg_sector',
      bannedSectors: ['Aerospace & Defense'],
    });
    const carbon = spec({
      ruleId: 'esg_carbon',
      type: 'esg_sector',
      bannedSectors: ['Oil & Gas Integrated', 'Thermal Coal'],
    });
    const ups = fundamentals({
      ticker: 'UPS',
      sector: 'Industrials',
      industry: 'Integrated Freight & Logistics',
    });
    const lmt = fundamentals({
      ticker: 'LMT',
      sector: 'Industrials',
      industry: 'Aerospace & Defense',
    });
    const xom = fundamentals({
      ticker: 'XOM',
      sector: 'Energy',
      industry: 'Oil & Gas Integrated',
    });
    const explain = (f: FinancialFundamentals, s: RuleSpec) =>
      generateExplanations([new EsgSectorPlugin().evaluate(f, s)], f, {
        [s.ruleId]: s,
      })[0].explanation;

    it('clears an industrial company that is not in defense', () => {
      expect(explain(ups, weapons)).toBe(
        'Company operates in the "Integrated Freight & Logistics" industry. It is not in the aerospace and defense industry.',
      );
    });

    it('flags the aerospace and defense industry, and says why', () => {
      expect(explain(lmt, weapons)).toBe(
        `Company operates in the "Aerospace & Defense" industry. Weapons makers and defense contractors sit in this industry. The provider's data doesn't separate defense from civil aerospace, so the ESG framework flags the whole industry.`,
      );
    });

    it('flags fossil-fuel industries and clears the rest', () => {
      expect(explain(xom, carbon)).toBe(
        'Company operates in the "Oil & Gas Integrated" industry. It produces, refines, transports or services fossil fuels, so the ESG framework excludes it for its carbon exposure.',
      );
      expect(explain(ups, carbon)).toBe(
        'Company operates in the "Integrated Freight & Logistics" industry. It is not one of the fossil-fuel industries the ESG framework excludes.',
      );
    });

    it('names the sector when a whole sector decided', () => {
      const wholeSector = { ...carbon, bannedSectors: ['Energy'] };
      expect(explain(xom, wholeSector)).toContain(
        'Company operates in the "Energy" sector.',
      );
    });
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
