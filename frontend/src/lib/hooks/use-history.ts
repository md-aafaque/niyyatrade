"use client";

import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { fetchOrderHistory, fetchComplianceHistory } from "@/lib/services/history";
import { useAuthStore } from "@/lib/stores/auth-store";

/**
 * History is per user: ask only once signed in. The order ticket asks for
 * pending orders on every asset page, so guests used to get a 401 there.
 */
function useSignedIn() {
  const token = useAuthStore((s) => s.token);
  const hydrated = useAuthStore((s) => s._hydrated);
  return hydrated ? !!token : false;
}

export function useOrderHistory(page: number = 1, limit: number = 20) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: ["history", "orders", page, limit],
    queryFn: () => fetchOrderHistory(page, limit),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    enabled: signedIn,
  });
}

export function useComplianceHistory(page: number = 1, limit: number = 20) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: ["history", "compliance", page, limit],
    queryFn: () => fetchComplianceHistory(page, limit),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    enabled: signedIn,
  });
}
