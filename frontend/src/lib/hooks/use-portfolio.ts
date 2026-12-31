"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchPortfolio } from "@/lib/services/portfolio";
import { portfolioKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/lib/stores/auth-store";
import { LIVE_POLL_MS, pollInterval } from "@/lib/polling";

export function usePortfolio(includeCompliance?: boolean) {
  const token = useAuthStore((s) => s.token);
  const hydrated = useAuthStore((s) => s._hydrated);
  const enabled = hydrated ? !!token : false;
  return useQuery({
    queryKey: portfolioKeys.detail(),
    queryFn: () => fetchPortfolio(includeCompliance),
    staleTime: 2_500,
    retry: 1,
    // Placing, cancelling and resetting refresh it at once (their mutations
    // invalidate it); polling picks up live P&L and limit orders the server
    // fills.
    refetchInterval: (query) => pollInterval(LIVE_POLL_MS, query.state),
    enabled,
  });
}
