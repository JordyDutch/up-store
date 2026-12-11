"use client";

import { useEffect, useState } from "react";

export interface TrendingCounts {
  /** Opens per app over the recent window (see /api/trending). Ranks Trending. */
  recent: Record<string, number>;
  /** All-time opens per app: breaks ties, e.g. apps with no recent opens. */
  allTime: Record<string, number>;
}

const EMPTY: TrendingCounts = { recent: {}, allTime: {} };

/**
 * Fetches the global app-open counts once after mount.
 *
 * Returns empty maps on the server and the first client render so any
 * consumer that orders by them produces SSR-stable markup; the real counts
 * arrive post-mount and trigger a re-sort. Failures resolve to empty maps
 * (Trending then keeps its fallback order) — the UI never blocks on this.
 */
export function useTrending(): TrendingCounts {
  const [counts, setCounts] = useState<TrendingCounts>(EMPTY);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/trending")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            counts?: Record<string, number>;
            allTime?: Record<string, number>;
          } | null
        ) => {
          if (cancelled || !data?.counts) return;
          setCounts({ recent: data.counts, allTime: data.allTime ?? {} });
        }
      )
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  return counts;
}
