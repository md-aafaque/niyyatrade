import { Info } from "lucide-react";

/** Shown with an INSUFFICIENT_DATA verdict: the engine fails closed. */
export function InsufficientDataNotice() {
  return (
    <div className="mb-3 flex items-start gap-2 rounded-md border border-slate-500/25 bg-slate-500/5 px-3 py-2">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" />
      <p className="text-[11px] leading-relaxed text-slate-300">
        Not enough data for a verdict: at least one check couldn&apos;t run
        because the data provider has no figure for it (marked &quot;Pending&quot;
        below). Treat this asset as unverified, not compliant.
      </p>
    </div>
  );
}
