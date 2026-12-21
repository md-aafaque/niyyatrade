"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { RuleAccordion } from "@/components/compliance/rule-accordion";
import { VERDICT_STYLES } from "@/lib/compliance-verdict";
import { cn } from "@/lib/utils";
import type { Framework } from "@/lib/services/identity";
import type { EvaluationReport } from "@/lib/services/compliance";
import {
  createCustomFramework,
  deleteCustomFramework,
  previewCustomFramework,
  updateCustomFramework,
  type CustomRules,
} from "@/lib/services/custom-frameworks";

// The industry screen matches the market-data provider's sector and industry
// names exactly, so offer those rather than free text.
const SECTORS = [
  "Financials",
  "Energy",
  "Utilities",
  "Basic Materials",
  "Industrials",
  "Real Estate",
  "Healthcare",
  "Technology",
  "Communication Services",
  "Consumer Cyclical",
  "Consumer Defensive",
];
const INDUSTRIES = [
  "Tobacco",
  "Beverages - Brewers",
  "Beverages - Wineries & Distilleries",
  "Gambling",
  "Resorts & Casinos",
  "Aerospace & Defense",
  "Banks - Diversified",
  "Insurance - Diversified",
  "Oil & Gas Integrated",
];

interface Draft {
  name: string;
  sector: { on: boolean; banned: string[] };
  debt: { on: boolean; threshold: string };
  interest: { on: boolean; threshold: string };
  companies: { on: boolean; tickers: string };
}

function draftFrom(framework?: Framework): Draft {
  const rules = framework?.defaultRules.rules ?? {};
  return {
    name: framework?.name ?? "",
    sector: {
      on: framework ? Boolean(rules.sector_screen) : true,
      banned: rules.sector_screen?.bannedSectors ?? ["Tobacco", "Gambling"],
    },
    debt: {
      on: framework ? Boolean(rules.debt_to_equity) : true,
      threshold: String(rules.debt_to_equity?.threshold ?? 33),
    },
    interest: {
      on: Boolean(rules.interest_income),
      threshold: String(rules.interest_income?.threshold ?? 5),
    },
    companies: {
      on: Boolean(rules.excluded_companies),
      tickers: (rules.excluded_companies?.bannedTickers ?? []).join(", "),
    },
  };
}

/** Same limits as the API's validation, checked before sending. */
function buildRules(draft: Draft): { rules: CustomRules } | { error: string } {
  const rules: CustomRules = {};
  if (draft.sector.on) {
    if (draft.sector.banned.length === 0) {
      return { error: "Pick at least one sector or industry to exclude." };
    }
    rules.sector_screen = { bannedSectors: draft.sector.banned };
  }
  if (draft.debt.on) {
    const threshold = Number(draft.debt.threshold);
    if (!(threshold >= 1 && threshold <= 100)) {
      return { error: "The debt threshold must be between 1% and 100%." };
    }
    rules.debt_to_equity = { threshold };
  }
  if (draft.interest.on) {
    const threshold = Number(draft.interest.threshold);
    if (!(threshold >= 0.1 && threshold <= 100)) {
      return { error: "The interest threshold must be between 0.1% and 100%." };
    }
    rules.interest_income = { threshold };
  }
  if (draft.companies.on) {
    const tickers = draft.companies.tickers
      .split(/[\s,]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);
    if (tickers.length === 0) {
      return { error: "Add at least one ticker to exclude." };
    }
    rules.excluded_companies = { bannedTickers: tickers };
  }
  if (Object.keys(rules).length === 0) {
    return { error: "Turn on at least one rule." };
  }
  return { rules };
}

function RuleToggle({
  id,
  label,
  hint,
  checked,
  onChange,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border p-3 transition-colors",
        checked ? "border-primary/30 bg-primary/5" : "border-border bg-surface/30",
      )}
    >
      <div className="flex items-start gap-2.5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 accent-emerald-500"
        />
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="text-xs font-medium">
            {label}
          </label>
          <p className="text-[11px] text-muted-foreground">{hint}</p>
          {checked && <div className="mt-2.5">{children}</div>}
        </div>
      </div>
    </div>
  );
}

function ThresholdInput({
  id,
  label,
  value,
  onChange,
  suffix,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix: string;
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <label htmlFor={id} className="text-muted-foreground">
        {label}
      </label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step="0.1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-20 text-xs"
      />
      <span className="text-muted-foreground">{suffix}</span>
    </div>
  );
}

function ChipGroup({
  title,
  options,
  selected,
  onToggle,
}: {
  title: string;
  options: string[];
  selected: string[];
  onToggle: (option: string) => void;
}) {
  return (
    <div className="mb-2">
      <p className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const on = selected.includes(option);
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(option)}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                on
                  ? "border-primary/40 bg-primary/15 text-foreground"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Builds a user-owned framework from the engine's rule plugins: pick rules,
 * set thresholds, preview the verdict on any ticker, then save.
 */
export function FrameworkBuilder({
  framework,
  onSaved,
  onDeleted,
}: {
  framework?: Framework;
  onSaved: (framework: Framework) => void;
  onDeleted?: (framework: Framework) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(framework));
  const [previewTicker, setPreviewTicker] = useState("AAPL");
  const [preview, setPreview] = useState<EvaluationReport | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const built = buildRules(draft);
  const problem =
    draft.name.trim().length < 2
      ? "Give the framework a name (at least 2 characters)."
      : "error" in built
        ? built.error
        : null;

  const update = <K extends keyof Draft>(key: K, value: Partial<Draft[K]>) =>
    setDraft((d) => ({ ...d, [key]: { ...(d[key] as object), ...value } }));

  const toggleBanned = (option: string) =>
    update("sector", {
      banned: draft.sector.banned.includes(option)
        ? draft.sector.banned.filter((o) => o !== option)
        : [...draft.sector.banned, option],
    });

  const previewMutation = useMutation({
    mutationFn: () => {
      if ("error" in built) throw new Error(built.error);
      return previewCustomFramework(previewTicker.trim().toUpperCase(), built.rules);
    },
    onSuccess: setPreview,
    onError: (err: Error) => toast.error("Preview failed", { description: err.message }),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (problem || "error" in built) throw new Error(problem ?? "Invalid rules");
      const input = { name: draft.name.trim(), rules: built.rules };
      return framework
        ? updateCustomFramework(framework.id, input)
        : createCustomFramework(input);
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["frameworks"] });
      void queryClient.invalidateQueries({ queryKey: ["compliance"] });
      toast.success(framework ? "Framework updated" : "Framework saved");
      onSaved(saved);
    },
    onError: (err: Error) =>
      toast.error("Couldn't save the framework", { description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteCustomFramework(framework!.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["frameworks"] });
      toast.success("Framework deleted");
      onDeleted?.(framework!);
    },
    onError: (err: Error) =>
      toast.error("Couldn't delete the framework", { description: err.message }),
  });

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="framework-name" className="text-xs font-medium text-muted-foreground">
          Name
        </label>
        <Input
          id="framework-name"
          value={draft.name}
          maxLength={60}
          placeholder="e.g. Halal-lite, No fossil fuels"
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          className="mt-1.5"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-medium text-muted-foreground">
          Rules (an asset must pass all of them)
        </legend>

        <RuleToggle
          id="rule-sector"
          label="Industry screen"
          hint="Exclude companies whose sector or industry is on your list."
          checked={draft.sector.on}
          onChange={(on) => update("sector", { on })}
        >
          <ChipGroup title="Sectors" options={SECTORS} selected={draft.sector.banned} onToggle={toggleBanned} />
          <ChipGroup title="Industries" options={INDUSTRIES} selected={draft.sector.banned} onToggle={toggleBanned} />
        </RuleToggle>

        <RuleToggle
          id="rule-debt"
          label="Debt ratio"
          hint="Total debt as a share of market capitalization."
          checked={draft.debt.on}
          onChange={(on) => update("debt", { on })}
        >
          <ThresholdInput
            id="debt-threshold"
            label="Below"
            value={draft.debt.threshold}
            onChange={(threshold) => update("debt", { threshold })}
            suffix="% of market cap"
          />
        </RuleToggle>

        <RuleToggle
          id="rule-interest"
          label="Interest income"
          hint="Interest earned as a share of total revenue."
          checked={draft.interest.on}
          onChange={(on) => update("interest", { on })}
        >
          <ThresholdInput
            id="interest-threshold"
            label="Below"
            value={draft.interest.threshold}
            onChange={(threshold) => update("interest", { threshold })}
            suffix="% of revenue"
          />
        </RuleToggle>

        <RuleToggle
          id="rule-companies"
          label="Excluded companies"
          hint="Specific tickers you never want to hold."
          checked={draft.companies.on}
          onChange={(on) => update("companies", { on })}
        >
          <textarea
            aria-label="Tickers to exclude"
            value={draft.companies.tickers}
            onChange={(e) => update("companies", { tickers: e.target.value })}
            placeholder="XOM, CVX, MO"
            rows={2}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-xs uppercase outline-none focus-visible:border-ring"
          />
        </RuleToggle>
      </fieldset>

      <div className="rounded-lg border border-border bg-surface/40 p-3">
        <p className="mb-2 text-xs font-medium">Preview on a ticker</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            previewMutation.mutate();
          }}
        >
          <Input
            aria-label="Preview ticker"
            value={previewTicker}
            onChange={(e) => setPreviewTicker(e.target.value)}
            className="h-8 w-32 font-mono text-xs uppercase"
          />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={previewMutation.isPending || !previewTicker.trim() || "error" in built}
          >
            {previewMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Preview
          </Button>
        </form>
        {preview && (
          <div className="mt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-xs font-semibold">{preview.assetId}</span>
              <Badge data-testid="preview-verdict" className={VERDICT_STYLES[preview.verdict].badge}>
                {VERDICT_STYLES[preview.verdict].label}
              </Badge>
            </div>
            <RuleAccordion rules={preview.rules} />
          </div>
        )}
      </div>

      {problem && <p className="text-[11px] text-amber-300">{problem}</p>}

      <div className="flex items-center gap-2">
        {framework &&
          (confirmDelete ? (
            <Button
              size="sm"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              Confirm delete
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          ))}
        <Button
          size="sm"
          className="ml-auto"
          disabled={saveMutation.isPending || Boolean(problem)}
          onClick={() => saveMutation.mutate()}
        >
          {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {framework ? "Save changes" : "Save framework"}
        </Button>
      </div>
    </div>
  );
}
