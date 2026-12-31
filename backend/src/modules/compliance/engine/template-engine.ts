import type { RuleSpec } from './interfaces/rule-evaluator.interface';
import type { FinancialFundamentals } from '../../market-data/acl/market-data.schemas';
import type { RuleResult } from './interfaces/rule-result.interface';
import { debtBase } from './plugins/debt-rule.plugin';

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  INR: '₹',
  GBP: '£',
  EUR: '€',
};

/** Amounts are in the trading currency (MarketDataService converts them). */
function formatAmount(value: number, currency: string): string {
  const code = currency.toUpperCase();
  const unit = CURRENCY_SYMBOLS[code] ?? `${code} `;
  if (value >= 1_000_000_000_000) {
    return `${unit}${(value / 1_000_000_000_000).toFixed(1)}T`;
  }
  if (value >= 1_000_000_000) {
    return `${unit}${(value / 1_000_000_000).toFixed(1)}B`;
  }
  if (value >= 1_000_000) {
    return `${unit}${(value / 1_000_000).toFixed(1)}M`;
  }
  return `${unit}${value.toLocaleString()}`;
}

const pct = (spec: RuleSpec, fallback: number) =>
  `${(spec.threshold ?? fallback).toFixed(0)}%`;

/**
 * Turns rule results into plain-English explanations. `rules` must be the
 * specs the rules were evaluated with (user overrides merged in), so the
 * thresholds quoted here are the ones actually applied. Results without data
 * keep the plugin's "couldn't run" explanation.
 */
export function generateExplanations(
  results: RuleResult[],
  fundamentals: FinancialFundamentals,
  rules: Record<string, RuleSpec>,
): RuleResult[] {
  return results.map((result) => {
    const spec = rules[result.ruleId];
    if (!spec || !result.dataAvailable) return result;

    const sector = fundamentals.sector ?? 'N/A';
    const ticker = fundamentals.ticker ?? 'N/A';
    const money = (value: number) =>
      formatAmount(value, fundamentals.currency ?? 'USD');
    const placeOf = (value: string) =>
      value === fundamentals.industry
        ? `the "${value}" industry`
        : `the "${value}" sector`;
    let explanation = result.explanation;

    switch (result.ruleId) {
      case 'debt_to_equity': {
        const base = debtBase(fundamentals);
        if (base && fundamentals.totalDebt != null) {
          const ratio = (fundamentals.totalDebt / base.value) * 100;
          explanation = `Total debt of ${money(fundamentals.totalDebt)} divided by ${base.label} of ${money(base.value)} equals ${ratio.toFixed(1)}%. ${
            result.passed
              ? `This is below the ${pct(spec, 33.33)} threshold.`
              : `This is at or above the ${pct(spec, 33.33)} threshold.`
          }`;
        }
        break;
      }

      case 'interest_income':
        if (fundamentals.interestIncome != null && fundamentals.totalRevenue) {
          const ratio =
            (fundamentals.interestIncome / fundamentals.totalRevenue) * 100;
          explanation = `Interest income of ${money(fundamentals.interestIncome)} divided by total revenue of ${money(fundamentals.totalRevenue)} equals ${ratio.toFixed(1)}%. ${
            result.passed
              ? `This is below the ${pct(spec, 5)} threshold.`
              : `This is at or above the ${pct(spec, 5)} threshold.`
          }`;
        }
        break;

      case 'sector_screen': {
        const where = fundamentals.industry
          ? `the "${sector}" sector ("${fundamentals.industry}" industry)`
          : `the "${sector}" sector`;
        explanation = `Company operates in ${where}. ${
          result.passed
            ? 'This business is permissible under the selected framework.'
            : 'This business is not permissible under the selected framework.'
        }`;
        break;
      }

      // The ESG screens match an industry, or a whole sector if one is
      // listed; actualValue is the one that decided.
      case 'esg_carbon':
        explanation = `Company operates in ${placeOf(result.actualValue)}. ${
          result.passed
            ? 'It is not one of the fossil-fuel industries the ESG framework excludes.'
            : 'It produces, refines, transports or services fossil fuels, so the ESG framework excludes it for its carbon exposure.'
        }`;
        break;

      case 'esg_weapons':
        explanation = `Company operates in ${placeOf(result.actualValue)}. ${
          result.passed
            ? 'It is not in the aerospace and defense industry.'
            : "Weapons makers and defense contractors sit in this industry. The provider's data doesn't separate defense from civil aerospace, so the ESG framework flags the whole industry."
        }`;
        break;

      case 'esg_tobacco_alcohol':
        explanation = result.passed
          ? `${ticker} is not on the framework's list of tobacco and alcohol producers.`
          : `${ticker} is on the framework's list of tobacco and alcohol producers, which the ESG framework excludes.`;
        break;

      case 'bds_companies':
        explanation = result.passed
          ? `This company (${ticker}) is not on the BDS divestment shortlist.`
          : `This company (${ticker}) is on the BDS divestment shortlist — identified by the BDS movement as complicit in the Israeli occupation, apartheid, or settlements. Consider divesting per the BDS movement's call.`;
        break;

      default:
        // Rules with other IDs (e.g. user-built frameworks): explain by type.
        if (spec.type === 'sector' || spec.type === 'esg_sector') {
          explanation = `Company operates in the "${sector}" sector, which ${
            result.passed ? 'is not' : 'is'
          } on this framework's excluded list (${(spec.bannedSectors ?? []).join(', ')}).`;
        } else if (spec.type === 'ticker_list') {
          explanation = `${ticker} ${result.passed ? 'is not' : 'is'} on this framework's list of ${
            (spec.bannedTickers ?? []).length
          } excluded companies.`;
        }
    }

    return { ...result, explanation };
  });
}
