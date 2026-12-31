"use client";

import { useQuery } from "@tanstack/react-query";
import { getDepth } from "@/lib/services/market-data";
import { marketDataKeys } from "@/lib/query-keys";
import { useMarketStatus } from "@/app/(app)/assets/[ticker]/client";
import { LIVE_POLL_MS, pollInterval } from "@/lib/polling";

/** `onScreen: false` pauses polling while the order book is scrolled away. */
export function useDepth(ticker: string, opts?: { onScreen?: boolean }) {
  const marketStatus = useMarketStatus();
  const paused = marketStatus === "CLOSED" || opts?.onScreen === false;

  return useQuery({
    queryKey: marketDataKeys.depth(ticker),
    queryFn: () => getDepth(ticker),
    enabled: ticker.length > 0,
    staleTime: 30_000,
    retry: 1,
    refetchInterval: (query) => pollInterval(LIVE_POLL_MS, query.state, paused),
    refetchIntervalInBackground: false,
  });
}
