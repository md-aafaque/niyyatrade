/**
 * How often open pages poll for live data. The API runs on a free host, and
 * both Yahoo and the host's edge rate-limit it, so a page asks only as often
 * as the data can usefully change, and stops asking at full speed while the
 * API is failing.
 */

/** Quotes, order books, watchlist prices and the portfolio. */
export const LIVE_POLL_MS = 15_000;

/** Candles gain one bar per interval; the live quote ticks the last bar in between. */
export const CANDLES_POLL_MS = 60_000;

/** After a failed fetch, poll no more often than this. */
export const FAILED_POLL_MS = 60_000;

/**
 * A TanStack Query `refetchInterval`: every `everyMs`, never while `paused`
 * (market closed, panel off screen), and at most once a minute after a
 * failed fetch. A refused or rate-limited call repeated every few seconds
 * only keeps it refused.
 */
export function pollInterval(
  everyMs: number,
  state: { status: string },
  paused = false,
): number | false {
  if (paused) return false;
  return state.status === "error" ? Math.max(everyMs, FAILED_POLL_MS) : everyMs;
}
