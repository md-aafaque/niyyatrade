import { Injectable } from '@nestjs/common';
import type {
  IRuleEvaluator,
  RuleSpec,
} from '../interfaces/rule-evaluator.interface';
import type { RuleResult } from '../interfaces/rule-result.interface';
import type { FinancialFundamentals } from '../../../market-data/acl/market-data.schemas';

/**
 * Excludes companies whose sector or industry is on the rule's list. The
 * built-in ESG screens list industries: whole sectors were too broad (the
 * Industrials sector holds airlines and freight as well as defense, and
 * Utilities holds wind and solar operators).
 */
@Injectable()
export class EsgSectorPlugin implements IRuleEvaluator {
  canEvaluate(rule: RuleSpec): boolean {
    return rule.type === 'esg_sector';
  }

  evaluate(fundamentals: FinancialFundamentals, rule: RuleSpec): RuleResult {
    const banned = rule.bannedSectors ?? [];
    const { sector, industry } = fundamentals;
    const base = {
      ruleId: rule.ruleId,
      name: rule.name ?? 'ESG Sector Screen',
      thresholdValue: `Excluded: ${banned.join(', ')}`,
      explanation: '',
    };

    // A banned sector fails on its own, industry known or not.
    if (sector != null && banned.includes(sector)) {
      return {
        ...base,
        passed: false,
        actualValue: sector,
        dataAvailable: true,
      };
    }

    if (industry == null) {
      return {
        ...base,
        passed: true,
        actualValue: 'N/A',
        explanation:
          "Industry data is unavailable, so this check couldn't run.",
        dataAvailable: false,
      };
    }

    return {
      ...base,
      passed: !banned.includes(industry),
      actualValue: industry,
      dataAvailable: true,
    };
  }
}
