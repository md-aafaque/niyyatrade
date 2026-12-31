"use client";

import { useQuery } from "@tanstack/react-query";
import { getQuote } from "@/lib/services/market-data";
import { quoteKeys } from "@/lib/query-keys";
import { LIVE_POLL_MS, pollInterval } from "@/lib/polling";

export function useQuote(ticker: string) {
  return useQuery({
    queryKey: quoteKeys.detail(ticker),
    queryFn: () => getQuote(ticker),
    enabled: ticker.length > 0,
    staleTime: 30_000,
    retry: 1,
    // Each component using the quote polls on its own timer, so the quote's
    // own market status decides when to stop: components that weren't handed
    // a status kept a closed market polling.
    refetchInterval: (query) =>
      pollInterval(
        LIVE_POLL_MS,
        query.state,
        query.state.data?.marketStatus === "CLOSED",
      ),
    refetchIntervalInBackground: false,
  });
}
