import { api } from "@/lib/api";
import type { Framework } from "@/lib/services/identity";
import type { EvaluationReport } from "@/lib/services/compliance";

/** The rule plugins a user can combine; each one at most once. */
export interface CustomRules {
  sector_screen?: { bannedSectors: string[] };
  debt_to_equity?: { threshold: number };
  interest_income?: { threshold: number };
  excluded_companies?: { bannedTickers: string[] };
}

export interface CustomFrameworkInput {
  name: string;
  rules: CustomRules;
}

export async function createCustomFramework(
  input: CustomFrameworkInput,
): Promise<Framework> {
  const { data } = await api.post<{ data: Framework }>("/frameworks/custom", input);
  return data.data;
}

export async function updateCustomFramework(
  id: string,
  input: CustomFrameworkInput,
): Promise<Framework> {
  const { data } = await api.put<{ data: Framework }>(`/frameworks/custom/${id}`, input);
  return data.data;
}

export async function deleteCustomFramework(id: string): Promise<void> {
  await api.delete(`/frameworks/custom/${id}`);
}

export async function previewCustomFramework(
  ticker: string,
  rules: CustomRules,
): Promise<EvaluationReport> {
  const { data } = await api.post<{ data: EvaluationReport }>(
    "/frameworks/custom/preview",
    { ticker, rules },
  );
  return data.data;
}
