import { NextResponse } from "next/server";

import { getTrendingCounts, TRENDING_WINDOW_DAYS } from "@/lib/openCounts";

export const dynamic = "force-dynamic";

/**
 * Trending counts. `counts` is opens per app over the last
 * TRENDING_WINDOW_DAYS days, which Trending ranks by; `allTime` breaks ties
 * (and orders apps with no recent opens). Short CDN cache (30s) keeps Redis
 * reads cheap while staying fresh; empty maps (storage not configured / no
 * opens yet) are a valid response.
 */
export async function GET() {
  try {
    const { recent, allTime } = await getTrendingCounts();
    return NextResponse.json(
      { counts: recent, allTime, windowDays: TRENDING_WINDOW_DAYS },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (error) {
    console.error("[trending] failed", error);
    return NextResponse.json(
      { counts: {}, allTime: {}, windowDays: TRENDING_WINDOW_DAYS },
      { status: 200 }
    );
  }
}
