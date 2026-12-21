"use client";

import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { useServerStatus } from "@/lib/stores/server-status-store";

const RETRY_MS = 10_000;
const MAX_ATTEMPTS = 6;

/**
 * The API runs on a free host that sleeps after 15 idle minutes and takes
 * about a minute to wake. Ping it as soon as the app loads so it is warming
 * up while the visitor reads, and say what's going on if a call is slow.
 * (The "waking" flag itself is set by the interceptors in lib/api.ts.)
 */
export function ServerWakeBanner() {
  const waking = useServerStatus((s) => s.waking);

  useEffect(() => {
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const ping = async () => {
      attempts += 1;
      try {
        await api.get("/health/live");
      } catch (err) {
        // No response at all means it is still waking; any HTTP status means it's up.
        const answered = Boolean((err as { response?: unknown }).response);
        if (!answered && attempts < MAX_ATTEMPTS) {
          retry = setTimeout(() => void ping(), RETRY_MS);
        }
      }
    };
    void ping();
    return () => clearTimeout(retry);
  }, []);

  if (!waking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-4 z-[60] mx-auto flex w-fit items-center gap-2 rounded-full border border-amber-500/30 bg-[#111827]/95 px-4 py-2 text-xs text-amber-200 shadow-lg backdrop-blur"
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      Waking the server (free hosting), about 30 s
    </div>
  );
}
