import { computeVerdict } from './verdict';
import type { RuleResult } from './interfaces/rule-result.interface';
import type { RuleSpec } from './interfaces/rule-evaluator.interface';

const result = (
  ruleId: string,
  passed: boolean,
  dataAvailable = true,
): RuleResult => ({
  ruleId,
  name: ruleId,
  passed,
  dataAvailable,
  actualValue: dataAvailable ? 'x' : 'N/A',
  thresholdValue: 'y',
  explanation: '',
});

const specs: Record<string, RuleSpec> = {
  debt: {
    ruleId: 'debt',
    name: 'Debt',
    description: '',
    type: 'percentage',
    operator: 'less_than',
  },
  interest: {
    ruleId: 'interest',
    name: 'Interest',
    description: '',
    type: 'percentage',
    operator: 'less_than',
  },
  labour: {
    ruleId: 'labour',
    name: 'Labour',
    description: '',
    type: 'esg_insufficient_data',
    operator: '',
  },
};

describe('computeVerdict', () => {
  it('is COMPLIANT when every check ran and passed', () => {
    expect(
      computeVerdict([result('debt', true), result('interest', true)], specs),
    ).toBe('COMPLIANT');
  });

  it('is NON_COMPLIANT when a check fails on real data', () => {
    expect(
      computeVerdict([result('debt', false), result('interest', true)], specs),
    ).toBe('NON_COMPLIANT');
  });

  it('fails closed: a check without data gives INSUFFICIENT_DATA, not a pass', () => {
    expect(
      computeVerdict(
        [result('debt', true), result('interest', true, false)],
        specs,
      ),
    ).toBe('INSUFFICIENT_DATA');
  });

  it('lets a real failure win over missing data', () => {
    expect(
      computeVerdict(
        [result('debt', false), result('interest', true, false)],
        specs,
      ),
    ).toBe('NON_COMPLIANT');
  });

  it('ignores disclosure-only criteria that have no data source yet', () => {
    expect(
      computeVerdict(
        [result('debt', true), result('labour', true, false)],
        specs,
      ),
    ).toBe('COMPLIANT');
  });

  it('is COMPLIANT for a framework with no rules', () => {
    expect(computeVerdict([], {})).toBe('COMPLIANT');
  });
});
