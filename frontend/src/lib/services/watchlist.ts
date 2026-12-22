import { api } from "@/lib/api";
import type { Verdict } from "@/lib/services/compliance";

export interface WatchlistItem {
  id: string;
  ticker: string;
  name: string;
  sector: string;
  addedAt: string;
}

export interface WatchlistCompliance {
  /**
   * Per watched ticker, its verdict under each framework asked for, keyed by
   * slug; null when that one couldn't be evaluated.
   */
  items: Array<{ ticker: string; verdicts: Record<string, Verdict | null> }>;
}

export async function fetchWatchlist(): Promise<WatchlistItem[]> {
  const { data } = await api.get<{ data: WatchlistItem[] }>("/watchlist");
  return data.data;
}

/** Every watched ticker's verdict under the given frameworks, in one request. */
export async function fetchWatchlistCompliance(
  frameworks: string[],
): Promise<WatchlistCompliance> {
  const { data } = await api.get<{ data: WatchlistCompliance }>(
    "/watchlist/compliance",
    { params: { frameworks: frameworks.join(",") } },
  );
  return data.data;
}

export async function addToWatchlist(ticker: string): Promise<WatchlistItem> {
  const { data } = await api.post<{ data: WatchlistItem }>("/watchlist", {
    ticker,
  });
  return data.data;
}

export async function removeFromWatchlist(ticker: string): Promise<void> {
  await api.delete(`/watchlist/${ticker}`);
}
