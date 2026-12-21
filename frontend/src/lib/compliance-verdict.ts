import type { Verdict } from "@/lib/services/compliance";

interface VerdictStyle {
  label: string;
  /** Classes for the verdict badge. */
  badge: string;
  /** Classes for a card or panel tinted by the verdict. */
  panel: string;
}

/** One look per verdict, shared by every compliance badge in the app. */
export const VERDICT_STYLES: Record<Verdict, VerdictStyle> = {
  COMPLIANT: {
    label: "Compliant",
    badge: "bg-emerald-subtle text-emerald-light border-emerald/20",
    panel: "border-emerald/30 bg-emerald/[0.03]",
  },
  NON_COMPLIANT: {
    label: "Non-Compliant",
    badge: "bg-red-500/10 text-red-400 border-red-500/20",
    panel: "border-red-500/30 bg-red-500/[0.03]",
  },
  INSUFFICIENT_DATA: {
    label: "Insufficient data",
    badge: "bg-slate-500/10 text-slate-300 border-slate-500/25",
    panel: "border-slate-500/30 bg-slate-500/[0.04]",
  },
};

/**
 * Several verdicts (e.g. one per framework) folded into one: a failure wins,
 * then an unverifiable check; only all-compliant is compliant.
 */
export function combineVerdicts(verdicts: Verdict[]): Verdict {
  if (verdicts.includes("NON_COMPLIANT")) return "NON_COMPLIANT";
  if (verdicts.includes("INSUFFICIENT_DATA")) return "INSUFFICIENT_DATA";
  return "COMPLIANT";
}
