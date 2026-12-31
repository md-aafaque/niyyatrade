"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { getQuotes, type MarketQuote } from "@/lib/services/market-data";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { formatCents, formatPercent } from "@/lib/utils";
import { useRemoveFromWatchlist, useWatchlistCompliance } from "@/lib/hooks/use-watchlist";
import { useFrameworks } from "@/lib/hooks/use-frameworks";
import { useComplianceFrameworkStore } from "@/lib/stores/compliance-framework-store";
import { VERDICT_STYLES } from "@/lib/compliance-verdict";
import { LIVE_POLL_MS, pollInterval } from "@/lib/polling";
import { X } from "lucide-react";
import type { WatchlistItem } from "@/lib/services/watchlist";
import type { Verdict } from "@/lib/services/compliance";
import { useMemo } from "react";

interface WatchlistTableProps {
  items: WatchlistItem[];
}

/** One badge per selected framework, as on the portfolio. */
function ComplianceCell({
  verdicts,
  frameworkSlugs,
  frameworkNames,
  isLoading,
}: {
  verdicts?: Record<string, Verdict | null>;
  frameworkSlugs: string[];
  frameworkNames: Map<string, string>;
  isLoading: boolean;
}) {
  if (frameworkSlugs.length === 0) {
    return <span className="text-xs text-muted-foreground">--</span>;
  }
  if (isLoading) {
    return <Skeleton className="h-4 w-20 rounded-full" />;
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {frameworkSlugs.map((slug) => {
        const name = frameworkNames.get(slug) ?? slug;
        const verdict = verdicts?.[slug];
        if (!verdict) {
          return (
            <Badge
              key={slug}
              variant="outline"
              className="text-[10px] text-muted-foreground"
              title={`${name}: couldn't be evaluated`}
            >
              --
            </Badge>
          );
        }
        const style = VERDICT_STYLES[verdict];
        return (
          <Badge
            key={slug}
            variant={verdict === "NON_COMPLIANT" ? "destructive" : "default"}
            className={`text-[10px] ${style.badge}`}
            title={name}
          >
            {style.label}
          </Badge>
        );
      })}
    </div>
  );
}

function PriceCell({ quote, isLoading }: { quote?: MarketQuote; isLoading: boolean }) {
  if (isLoading) {
    return <Skeleton className="h-4 w-20" />;
  }

  if (!quote) {
    return <span className="text-xs text-muted-foreground">--</span>;
  }

  const positive = quote.changePercent >= 0;

  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs">{formatCents(quote.priceCents, quote.currency)}</span>
      <span
        className={`font-mono text-[10px] ${
          positive ? "text-emerald-light" : "text-danger"
        }`}
      >
        {formatPercent(quote.changePercent / 100)}
      </span>
    </div>
  );
}

export function WatchlistTable({ items }: WatchlistTableProps) {
  const removeMutation = useRemoveFromWatchlist();
  const tickers = useMemo(() => items.map((i) => i.ticker), [items]);
  const { data: quotesMap, isLoading: quotesLoading } = useQuery<Record<string, MarketQuote>>({
    queryKey: ["quotes", ...tickers],
    queryFn: async () => {
      if (tickers.length === 0) return {};
      const raw = await getQuotes(tickers);
      return raw.reduce((acc, q) => {
        acc[q.ticker] = q;
        return acc;
      }, {} as Record<string, MarketQuote>);
    },
    enabled: tickers.length > 0,
    staleTime: LIVE_POLL_MS,
    refetchInterval: (query) => pollInterval(LIVE_POLL_MS, query.state),
    refetchIntervalInBackground: false,
  });
  const frameworkSlugs = useComplianceFrameworkStore((s) => s.selectedFrameworks);
  const { data: compliance, isLoading: complianceLoading } = useWatchlistCompliance(
    tickers,
    frameworkSlugs,
  );
  const { data: frameworks } = useFrameworks();
  const verdictsByTicker = useMemo(
    () => new Map((compliance?.items ?? []).map((i) => [i.ticker, i.verdicts])),
    [compliance],
  );
  const frameworkNames = useMemo(
    () => new Map((frameworks ?? []).map((f) => [f.slug, f.name])),
    [frameworks],
  );

  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface/50">
              <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">
                Asset
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground hidden sm:table-cell">
                Name
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">
                Price / Change
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">
                Compliance
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground hidden md:table-cell">
                Sector
              </th>
              <th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className="border-b border-border transition-colors hover:bg-surface-hover/50 last:border-b-0"
              >
                <td className="px-4 py-2.5">
                  <Link
                    href={`/assets/${item.ticker}`}
                    className="font-semibold font-mono text-xs text-primary hover:underline"
                  >
                    {item.ticker}
                  </Link>
                </td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground max-w-[200px] truncate hidden sm:table-cell">
                  {item.name}
                </td>
                <td className="px-4 py-2.5">
                  <PriceCell quote={quotesMap?.[item.ticker]} isLoading={quotesLoading} />
                </td>
                <td className="px-4 py-2.5">
                  <ComplianceCell
                    verdicts={verdictsByTicker.get(item.ticker)}
                    frameworkSlugs={frameworkSlugs}
                    frameworkNames={frameworkNames}
                    isLoading={complianceLoading}
                  />
                </td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground hidden md:table-cell">
                  {item.sector}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => removeMutation.mutate(item.ticker)}
                    disabled={removeMutation.isPending}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    aria-label={`Remove ${item.ticker}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
