import { NextRequest, NextResponse, after } from "next/server";
import { recordMovieViewSupabase } from "@/services/communityWatchService";
import { NO_CACHE_HEADERS } from "@/lib/cacheHeaders";
import {
  enforceRateLimit,
  buildRateLimitResponse,
} from "@/lib/rateLimit";
import { verifyServerAuth } from "@/lib/serverAuth";

export const maxDuration = 10;

export async function POST(req: NextRequest) {
  try {
    // 1. Giới hạn tần suất in-memory (0ms, 0 Redis commands) - ngăn chặn bot spam ghi dữ liệu
    const rateLimit = await enforceRateLimit(req, {
      namespace: "record-view",
      maxRequests: 30,
      windowSeconds: 60,
      failClosed: false,
      strategy: "in-memory-only",
    });
    if (!rateLimit.allowed) {
      return buildRateLimitResponse(rateLimit, "Too many record view requests. Please try again later.");
    }

    // 2. Bắt buộc xác thực đăng nhập phía Server: khóa hoàn toàn khách vãng lai/bot ghi vào Supabase
    const auth = await verifyServerAuth(req);
    if (!auth.isAuthenticated || !auth.userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    let body: Record<string, unknown> | null = null;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON body" },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    const {
      slug,
      title,
      poster,
      thumb,
      year,
      quality,
      category,
    } = (body || {}) as {
      slug?: string;
      title?: string;
      poster?: string;
      thumb?: string;
      year?: string | number;
      quality?: string;
      category?: string;
    };

    if (!slug || typeof slug !== "string") {
      return NextResponse.json(
        { success: false, error: "Thiếu slug phim" },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const cleanSlug = slug.trim();
    const verifiedUserId = auth.userId;

    // 3. Ghi nhận lịch sử xem cá nhân vào Supabase sau khi response đã trả về
    // Dùng after() để DB write không blocking response → giảm Active CPU từ ~1.84s → ~200ms
    const recordPayload = {
      slug: cleanSlug,
      title: title || cleanSlug,
      poster,
      thumb,
      year: Number(year) || undefined,
      quality,
      category,
      userId: verifiedUserId,
    };

    after(async () => {
      await recordMovieViewSupabase(recordPayload).catch((err: unknown) => {
        console.warn("[record-view API] Lỗi ghi watch_history (background):", err);
      });
    });

    return NextResponse.json({ success: true }, { headers: NO_CACHE_HEADERS });
  } catch (err) {
    console.warn("[record-view API] Lỗi:", err);
    return NextResponse.json(
      { success: false, error: "Internal error" },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
