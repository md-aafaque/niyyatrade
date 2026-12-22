import { Injectable } from '@nestjs/common';
import type {
  IRuleEvaluator,
  RuleSpec,
} from '../interfaces/rule-evaluator.interface';
import type { RuleResult } from '../interfaces/rule-result.interface';
import type { FinancialFundamentals } from '../../../market-data/acl/market-data.schemas';

/**
 * AAOIFI Shariah Standard No. 35 screening criterion:
 * total debt must be less than 33.33% of the company's trailing
 * 12-month average market capitalization.
 *
 * We use the current market capitalization as a proxy for the TTM average.
 * When market-cap data is unavailable we conservatively fall back to
 * debt/total-assets and disclose that in the result explanation.
 */
export interface DebtBase {
  value: number;
  label: 'market capitalization' | 'total assets';
}

/**
 * What total debt is divided by: market cap whenever it is known, else total
 * assets. Debt above market cap is a ratio over 100%, a clear fail, so it
 * must not switch the base to total assets, which could turn it into a pass.
 * Shared with the explanation template so the sentence a user reads always
 * describes the ratio that was actually checked.
 */
export function debtBase(f: FinancialFundamentals): DebtBase | null {
  if (f.totalDebt == null) return null;
  if (f.marketCap != null && f.marketCap > 0) {
    return { value: f.marketCap, label: 'market capitalization' };
  }
  if (f.totalAssets != null && f.totalAssets > 0) {
    return { value: f.totalAssets, label: 'total assets' };
  }
  return null;
}

@Injectable()
export class DebtRulePlugin implements IRuleEvaluator {
  canEvaluate(rule: RuleSpec): boolean {
    return rule.type === 'percentage' && rule.ruleId === 'debt_to_equity';
  }

  evaluate(fundamentals: FinancialFundamentals, rule: RuleSpec): RuleResult {
    const threshold = rule.threshold ?? 33.33;
    const name = rule.name ?? 'Debt-to-Market-Cap';
    const base = debtBase(fundamentals);

    if (fundamentals.totalDebt == null || !base) {
      return this.notAvailable(name, threshold);
    }

    const ratio = (fundamentals.totalDebt / base.value) * 100;
    return {
      ruleId: rule.ruleId,
      name,
      passed: ratio < threshold,
      actualValue: `${ratio.toFixed(1)}%`,
      thresholdValue: `< ${threshold.toFixed(0)}%`,
      explanation:
        base.label === 'total assets'
          ? 'Evaluated against total assets — market-cap data unavailable.'
          : '',
      dataAvailable: true,
    };
  }

  private notAvailable(name: string, threshold: number): RuleResult {
    return {
      ruleId: 'debt_to_equity',
      name,
      passed: true,
      actualValue: 'N/A',
      thresholdValue: `< ${threshold.toFixed(0)}%`,
      explanation:
        "Total debt, market cap or total assets data is unavailable, so this check couldn't run.",
      dataAvailable: false,
    };
  }
}
