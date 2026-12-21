import { api } from "@/lib/api";

export interface RuleResult {
  ruleId: string;
  name: string;
  passed: boolean;
  actualValue: string;
  thresholdValue: string;
  explanation: string;
  dataAvailable: boolean;
}

export interface DataCoverage {
  total: number;
  withData: number;
  withoutData: number;
  percentage: number;
}

/** INSUFFICIENT_DATA: a check could not run for lack of data (fails closed). */
export type Verdict = "COMPLIANT" | "NON_COMPLIANT" | "INSUFFICIENT_DATA";

export interface EvaluationReport {
  assetId: string;
  frameworkId: string;
  verdict: Verdict;
  rules: RuleResult[];
  dataCoverage: DataCoverage;
}

export async function evaluateCompliance(
  ticker: string,
  frameworkId?: string,
): Promise<EvaluationReport> {
  const { data } = await api.get<{ data: EvaluationReport }>(
    "/compliance/evaluate",
    {
      params: {
        ticker,
        ...(frameworkId ? { frameworkId } : {}),
      },
    },
  );
  return data.data;
}
