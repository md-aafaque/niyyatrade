import { Injectable } from '@nestjs/common';
import type {
  IRuleEvaluator,
  RuleSpec,
} from '../interfaces/rule-evaluator.interface';
import type { RuleResult } from '../interfaces/rule-result.interface';
import type { FinancialFundamentals } from '../../../market-data/acl/market-data.schemas';

const conventionalSectors = ['Financials', 'Conventional Financials'];

@Injectable()
export class SectorRulePlugin implements IRuleEvaluator {
  canEvaluate(rule: RuleSpec): boolean {
    return rule.type === 'sector';
  }

  evaluate(fundamentals: FinancialFundamentals, rule: RuleSpec): RuleResult {
    const banned = rule.bannedSectors ?? conventionalSectors;

    if (fundamentals.sector == null) {
      return {
        ruleId: rule.ruleId,
        name: rule.name ?? 'Sector Screening',
        passed: true,
        actualValue: 'N/A',
        thresholdValue: `Not in: ${banned.join(', ')}`,
        explanation: "Sector data is unavailable, so this check couldn't run.",
        dataAvailable: false,
      };
    }

    // Providers file many excluded businesses under an industry inside a
    // broad sector (Tobacco and Beverages - Brewers sit in Consumer
    // Defensive), so a banned entry matches either the sector or the industry.
    const bannedIndustry =
      fundamentals.industry != null && banned.includes(fundamentals.industry)
        ? fundamentals.industry
        : null;
    const passed = !banned.includes(fundamentals.sector) && !bannedIndustry;

    return {
      ruleId: rule.ruleId,
      name: rule.name ?? 'Sector Screening',
      passed,
      actualValue: bannedIndustry ?? fundamentals.sector,
      thresholdValue: `Not in: ${banned.join(', ')}`,
      explanation: '',
      dataAvailable: true,
    };
  }
}
