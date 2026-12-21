import { z } from 'zod';
import type { RuleSpec } from '../engine/interfaces/rule-evaluator.interface';

/** Per-user cap, so one account can't fill the table. */
export const MAX_CUSTOM_FRAMEWORKS = 10;

const ticker = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9.^&-]{1,20}$/, 'Invalid ticker');

/**
 * What a user can put in a framework: the existing rule plugins, each at
 * most once, with their parameters. Rule IDs are fixed because the debt
 * and interest plugins are keyed by them.
 */
export const customFrameworkSchema = z.strictObject({
  name: z.string().trim().min(2).max(60),
  rules: z
    .strictObject({
      sector_screen: z
        .strictObject({
          // Matched against the provider's sector or industry name.
          bannedSectors: z
            .array(z.string().trim().min(1).max(60))
            .min(1)
            .max(30),
        })
        .optional(),
      debt_to_equity: z
        .strictObject({ threshold: z.number().min(1).max(100) })
        .optional(),
      interest_income: z
        .strictObject({ threshold: z.number().min(0.1).max(100) })
        .optional(),
      excluded_companies: z
        .strictObject({ bannedTickers: z.array(ticker).min(1).max(500) })
        .optional(),
    })
    .refine((rules) => Object.values(rules).some(Boolean), {
      message: 'Pick at least one rule',
    }),
});

export type CustomFrameworkInput = z.infer<typeof customFrameworkSchema>;

export const previewSchema = z.strictObject({
  ticker,
  rules: customFrameworkSchema.shape.rules,
});

export type PreviewInput = z.infer<typeof previewSchema>;

/** Builder input → the engine's `defaultRules` JSON (same shape as built-ins). */
export function toEngineRules(
  rules: CustomFrameworkInput['rules'],
): Record<string, RuleSpec> {
  const out: Record<string, RuleSpec> = {};
  if (rules.sector_screen) {
    out.sector_screen = {
      ruleId: 'sector_screen',
      type: 'sector',
      operator: 'not_in',
      name: 'Industry Screening',
      description: 'Excludes companies in the chosen sectors or industries.',
      bannedSectors: [...new Set(rules.sector_screen.bannedSectors)],
    };
  }
  if (rules.debt_to_equity) {
    out.debt_to_equity = {
      ruleId: 'debt_to_equity',
      type: 'percentage',
      operator: 'less_than',
      name: 'Debt-to-Market-Cap',
      description: `Total debt must stay below ${rules.debt_to_equity.threshold}% of market capitalization (total assets if market cap is unavailable).`,
      threshold: rules.debt_to_equity.threshold,
    };
  }
  if (rules.interest_income) {
    out.interest_income = {
      ruleId: 'interest_income',
      type: 'percentage',
      operator: 'less_than',
      name: 'Interest Income',
      description: `Interest income must stay below ${rules.interest_income.threshold}% of total revenue.`,
      threshold: rules.interest_income.threshold,
    };
  }
  if (rules.excluded_companies) {
    out.excluded_companies = {
      ruleId: 'excluded_companies',
      type: 'ticker_list',
      operator: 'not_in',
      name: 'Excluded Companies',
      description: 'Companies you chose to exclude.',
      bannedTickers: [...new Set(rules.excluded_companies.bannedTickers)],
    };
  }
  return out;
}
