"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { FINANCIAL_GLOSSARY } from "@/lib/constants/glossary";
import { formatCents, formatDollarsCompact } from "@/lib/utils";
import { useFundamentals } from "@/lib/hooks/use-fundamentals";

interface KeyStatsProps {
  ticker: string;
}

function StatRow({
  label,
  value,
  tooltipTerm,
}: {
  label: string;
  value: string;
  tooltipTerm: string;
}) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {label}
        <InfoTooltip
          term={label}
          definition={
            FINANCIAL_GLOSSARY[tooltipTerm] ?? "No description available."
          }
        />
      </span>
      <span className="text-xs font-medium font-mono text-foreground">
        {value}
      </span>
    </div>
  );
}

export function KeyStats({ ticker }: KeyStatsProps) {
  const { data, isLoading, isError, refetch } = useFundamentals(ticker);

  if (isLoading) {
    return (
      <div className="rounded-lg border border-border bg-surface/50 p-4">
        <h2 className="mb-3 text-xs font-medium text-muted-foreground">
          Key Statistics
        </h2>
        <div className="space-y-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Fundamentals unavailable"
        message={`Could not load key statistics for ${ticker.toUpperCase()}.`}
        onRetry={() => refetch()}
      />
    );
  }

  const currency = data.currency ?? "USD";

  const formatDividend = (val: number | null) => {
    if (val === null) return "N/A";
    return `${(val * 100).toFixed(2)}%`;
  };

  const formatVolume = (val: number | null) => {
    if (val === null) return "N/A";
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(val);
  };

  const formatPrice = (val: number | null) => {
    if (val === null) return "N/A";
    return formatCents(Math.round(val * 100), currency);
  };

  const formatMoney = (val: number | null) => {
    if (val == null) return "N/A";
    return formatDollarsCompact(val, currency);
  };

  const reportedIn = data.reportingCurrency?.toUpperCase();
  const converted = !!reportedIn && reportedIn !== currency.toUpperCase();

  return (
    <div className="rounded-lg border border-border bg-surface/50 p-4">
      <h2 className="mb-3 text-xs font-medium text-muted-foreground">
        Key Statistics
      </h2>
      <div className="divide-y divide-border">
        <StatRow
          label="Market Cap"
          value={formatMoney(data.marketCap)}
          tooltipTerm="market-cap"
        />
        <StatRow
          label="P/E Ratio"
          value={data.peRatio ? data.peRatio.toFixed(2) : "N/A"}
          tooltipTerm="pe-ratio"
        />
        <StatRow
          label="Dividend Yield"
          value={formatDividend(data.dividendYield)}
          tooltipTerm="dividend-yield"
        />
        <StatRow
          label="Volume"
          value={formatVolume(data.volume)}
          tooltipTerm="volume"
        />
        <StatRow
          label="52W High"
          value={formatPrice(data.week52High)}
          tooltipTerm="52w-high"
        />
        <StatRow
          label="52W Low"
          value={formatPrice(data.week52Low)}
          tooltipTerm="52w-low"
        />
        <StatRow
          label="Revenue (last quarter)"
          value={formatMoney(data.totalRevenue)}
          tooltipTerm="revenue"
        />
        <StatRow
          label="Sector"
          value={data.sector}
          tooltipTerm="sector"
        />
        {data.industry && (
          <StatRow
            label="Industry"
            value={data.industry}
            tooltipTerm="sector"
          />
        )}
      </div>
      {converted && (
        <p className="mt-3 text-[11px] text-muted-foreground">
          {`${ticker.toUpperCase()} reports in ${reportedIn}; its statement figures are converted to ${currency.toUpperCase()} at today's rate.`}
        </p>
      )}
    </div>
  );
}
