import type { RuleSpec } from './interfaces/rule-evaluator.interface';
import type { RuleResult } from './interfaces/rule-result.interface';
import type { Verdict } from './interfaces/evaluation-report.interface';

/**
 * Criteria we have no data source for yet (e.g. ESG labour practices). They
 * are shown to the user for transparency but never decide the verdict.
 */
export const DISCLOSURE_RULE_TYPE = 'esg_insufficient_data';

/**
 * Fails closed. A rule that failed on real data makes the asset
 * NON_COMPLIANT. Otherwise, any check that couldn't run because the data
 * provider had no figure makes it INSUFFICIENT_DATA: the engine never
 * reports a pass it couldn't verify.
 */
export function computeVerdict(
  results: RuleResult[],
  specs: Record<string, RuleSpec>,
): Verdict {
  if (results.some((r) => r.dataAvailable && !r.passed)) {
    return 'NON_COMPLIANT';
  }
  const checks = results.filter(
    (r) => specs[r.ruleId]?.type !== DISCLOSURE_RULE_TYPE,
  );
  return checks.some((r) => !r.dataAvailable)
    ? 'INSUFFICIENT_DATA'
    : 'COMPLIANT';
}
