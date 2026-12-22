import { NextRequest, NextResponse } from "next/server";
import { buildEdgeCacheHeaders } from "@/lib/cacheHeaders";
import {
  enforceRateLimit,
  buildRateLimitResponse,
  RATE_LIMIT_PRESETS,
} from "@/lib/rateLimit";
import {
  getNetflixTop10,
  type NetflixRegion,
} from "@/services/netflix/netflixTop10Service";

export const revalidate = 21600; // Edge cache 6 giờ
export const maxDuration = 10;

export async function GET(req: NextRequest) {
  const rateLimit = await enforceRateLimit(
    req,
    RATE_LIMIT_PRESETS.PUBLIC_IN_MEMORY_READ
  );
  if (!rateLimit.allowed) {
    return buildRateLimitResponse(rateLimit);
  }

  const { searchParams } = new URL(req.url);
  const rawRegion = (searchParams.get("region") || "vn").toLowerCase();
  const region: NetflixRegion = rawRegion === "global" ? "global" : "vn";

  const snapshot = await getNetflixTop10(region);
  const edgeHeaders = buildEdgeCacheHeaders(21600, 86400);

  if (!snapshot || snapshot.items.length === 0) {
    return NextResponse.json(
      {
        success: true,
        region,
        week: null,
        updatedAt: null,
        items: [],
      },
      { headers: buildEdgeCacheHeaders(300, 600) }
    );
  }

  return NextResponse.json(
    {
      success: true,
      region: snapshot.region,
      week: snapshot.week,
      updatedAt: snapshot.updatedAt,
      items: snapshot.items,
    },
    { headers: edgeHeaders }
  );
}
