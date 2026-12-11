"server only";

import { Redis } from "@upstash/redis";

/**
 * Persistent app-open counters backed by Upstash Redis.
 *
 * Why Redis: opens are recorded with an atomic HINCRBY (no read-modify-write
 * race across concurrent serverless invocations), and the whole leaderboard is
 * read back with a single HGETALL. The data lives in Upstash, not in the Vercel
 * deployment, so counts survive both a browser refresh and a redeploy/upgrade.
 *
 * Graceful degradation: if the Upstash env vars are not configured (local dev,
 * or a deploy before the Marketplace integration is added), every function here
 * no-ops and reads return {}. The store keeps working — Trending simply falls
 * back to its shuffled order until real counts exist.
 *
 * Env: the Upstash Vercel Marketplace integration injects KV_REST_API_URL /
 * KV_REST_API_TOKEN; a manual Upstash setup uses UPSTASH_REDIS_REST_URL /
 * UPSTASH_REDIS_REST_TOKEN. Both naming schemes are accepted.
 */

const OPENS_KEY = "app:opens"; // hash: field = appId, value = all-time count
const DAILY_OPENS_PREFIX = "app:opens:day"; // hash per UTC day, same shape
const COOLDOWN_PREFIX = "open:cooldown"; // per-ip+app dedup window
const COOLDOWN_SECONDS = 600; // 10 minutes

/** Trending ranks by opens over this many UTC days, today included. */
export const TRENDING_WINDOW_DAYS = 30;
// Day buckets outlive the window a little, so a late read never misses one.
const DAILY_OPENS_TTL_SECONDS = (TRENDING_WINDOW_DAYS + 2) * 24 * 60 * 60;

const dayKey = (date: Date): string =>
  `${DAILY_OPENS_PREFIX}:${date.toISOString().slice(0, 10)}`;

/** The day-bucket keys of the trending window, newest first. */
export const trendingWindowKeys = (now: Date = new Date()): string[] =>
  Array.from({ length: TRENDING_WINDOW_DAYS }, (_, daysAgo) =>
    dayKey(new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000))
  );

const toCounts = (raw: Record<string, unknown> | null): Record<string, number> => {
  const counts: Record<string, number> = {};
  if (!raw) return counts;
  for (const [appId, value] of Object.entries(raw)) {
    const n = Number(value);
    if (Number.isFinite(n)) counts[appId] = n;
  }
  return counts;
};

const url =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "";
const token =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "";

let client: Redis | null = null;
if (url && token) {
  client = new Redis({ url, token });
}

export const isOpenTrackingEnabled = (): boolean => client !== null;

/**
 * Record one open of `appId` from `ip`. A short per-ip+app cooldown collapses
 * repeated opens from the same source so the ranking reflects real popularity
 * rather than how often someone clicks. Returns whether the open was counted.
 * Never throws — a tracking failure must not affect launching the app.
 */
export const recordOpen = async (
  appId: string,
  ip: string
): Promise<{ counted: boolean }> => {
  if (!client) return { counted: false };
  try {
    const cooldownKey = `${COOLDOWN_PREFIX}:${ip}:${appId}`;
    const fresh = await client.set(cooldownKey, 1, {
      nx: true,
      ex: COOLDOWN_SECONDS,
    });
    // `set` returns "OK" when the key was newly set, null when it already
    // existed (i.e. still within the cooldown window) — skip the increment.
    if (!fresh) return { counted: false };

    // All-time total plus today's bucket; the bucket expires once it has
    // left the trending window.
    const todayKey = dayKey(new Date());
    await client
      .pipeline()
      .hincrby(OPENS_KEY, appId, 1)
      .hincrby(todayKey, appId, 1)
      .expire(todayKey, DAILY_OPENS_TTL_SECONDS)
      .exec();
    return { counted: true };
  } catch (error) {
    console.error("[openCounts] recordOpen failed", error);
    return { counted: false };
  }
};

/** Read every app's all-time open count as a plain map. Empty when disabled/unset. */
export const getOpenCounts = async (): Promise<Record<string, number>> => {
  if (!client) return {};
  try {
    return toCounts(await client.hgetall<Record<string, unknown>>(OPENS_KEY));
  } catch (error) {
    console.error("[openCounts] getOpenCounts failed", error);
    return {};
  }
};

/**
 * Opens per app over the last TRENDING_WINDOW_DAYS UTC days (summed day
 * buckets) plus the all-time totals, read in one round trip. Empty maps when
 * disabled/unset. Opens recorded before the day buckets existed only count
 * all-time.
 */
export const getTrendingCounts = async (): Promise<{
  recent: Record<string, number>;
  allTime: Record<string, number>;
}> => {
  if (!client) return { recent: {}, allTime: {} };
  try {
    const keys = trendingWindowKeys();
    const pipeline = client.pipeline();
    pipeline.hgetall(OPENS_KEY);
    keys.forEach((key) => pipeline.hgetall(key));
    const [allTimeRaw, ...dayRaws] =
      await pipeline.exec<(Record<string, unknown> | null)[]>();

    const recent: Record<string, number> = {};
    for (const raw of dayRaws) {
      for (const [appId, n] of Object.entries(toCounts(raw))) {
        recent[appId] = (recent[appId] ?? 0) + n;
      }
    }
    return { recent, allTime: toCounts(allTimeRaw) };
  } catch (error) {
    console.error("[openCounts] getTrendingCounts failed", error);
    return { recent: {}, allTime: {} };
  }
};
