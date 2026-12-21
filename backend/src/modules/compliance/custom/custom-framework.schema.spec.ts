import {
  customFrameworkSchema,
  toEngineRules,
} from './custom-framework.schema';
import { SectorRulePlugin } from '../engine/plugins/sector-rule.plugin';
import { DebtRulePlugin } from '../engine/plugins/debt-rule.plugin';
import { InterestRulePlugin } from '../engine/plugins/interest-rule.plugin';
import { TickerListRulePlugin } from '../engine/plugins/ticker-list-rule.plugin';

const valid = {
  name: '  No banks, low debt  ',
  rules: {
    sector_screen: { bannedSectors: ['Financials', 'Financials', 'Tobacco'] },
    debt_to_equity: { threshold: 30 },
    interest_income: { threshold: 5 },
    excluded_companies: { bannedTickers: [' xom ', 'cvx', 'XOM'] },
  },
};

describe('customFrameworkSchema', () => {
  it('accepts a framework built from the rule plugins and normalises it', () => {
    const parsed = customFrameworkSchema.parse(valid);
    expect(parsed.name).toBe('No banks, low debt');
    expect(parsed.rules.excluded_companies?.bannedTickers).toEqual([
      'XOM',
      'CVX',
      'XOM',
    ]);
  });

  it.each([
    ['no rules at all', { name: 'Empty', rules: {} }],
    ['an unknown rule', { name: 'X', rules: { magic: { on: true } } }],
    [
      'a threshold out of range',
      { name: 'Debt', rules: { debt_to_equity: { threshold: 250 } } },
    ],
    [
      'an invalid ticker',
      {
        name: 'Tickers',
        rules: { excluded_companies: { bannedTickers: ['not a ticker!'] } },
      },
    ],
    [
      'an unexpected field',
      {
        name: 'Extra',
        ownerId: 'someone-else',
        rules: { interest_income: { threshold: 5 } },
      },
    ],
  ])('rejects %s', (_label, input) => {
    expect(customFrameworkSchema.safeParse(input).success).toBe(false);
  });
});

describe('toEngineRules', () => {
  const rules = toEngineRules(customFrameworkSchema.parse(valid).rules);

  it('produces specs the existing plugins evaluate', () => {
    expect(new SectorRulePlugin().canEvaluate(rules.sector_screen)).toBe(true);
    expect(new DebtRulePlugin().canEvaluate(rules.debt_to_equity)).toBe(true);
    expect(new InterestRulePlugin().canEvaluate(rules.interest_income)).toBe(
      true,
    );
    expect(
      new TickerListRulePlugin().canEvaluate(rules.excluded_companies),
    ).toBe(true);
  });

  it('carries thresholds and de-duplicated lists', () => {
    expect(rules.debt_to_equity.threshold).toBe(30);
    expect(rules.sector_screen.bannedSectors).toEqual([
      'Financials',
      'Tobacco',
    ]);
    expect(rules.excluded_companies.bannedTickers).toEqual(['XOM', 'CVX']);
  });
});
