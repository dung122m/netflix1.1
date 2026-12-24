import { NextRequest, NextResponse } from "next/server";
import { cacheService } from "@/lib/cache";
import { buildEdgeCacheHeaders } from "@/lib/cacheHeaders";
import { translateToVietnamese } from "@/lib/translate";
import {
  enforceRateLimit,
  buildRateLimitResponse,
  RATE_LIMIT_PRESETS,
} from "@/lib/rateLimit";

export const runtime = "nodejs";

const TRANSLATION_CACHE_TTL = 30 * 86400; // 30 ngày (2,592,000s)

export async function POST(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit(req, RATE_LIMIT_PRESETS.TRANSLATION);
    if (!rateLimit.allowed) {
      return buildRateLimitResponse(rateLimit);
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }

    const rawReviewId = body.reviewId;
    const rawText = body.text;

    // Validate reviewId
    if (!rawReviewId || typeof rawReviewId !== "string" || !rawReviewId.trim()) {
      return NextResponse.json(
        { error: "Thiếu hoặc sai định dạng reviewId." },
        { status: 400 }
      );
    }
    const cleanReviewId = rawReviewId.trim().slice(0, 128);

    // Validate text
    if (!rawText || typeof rawText !== "string" || !rawText.trim()) {
      return NextResponse.json(
        { error: "Thiếu hoặc rỗng nội dung đánh giá." },
        { status: 400 }
      );
    }

    const cleanText = rawText.trim();
    if (cleanText.length > 10000) {
      return NextResponse.json(
        { error: "Độ dài đánh giá vượt quá giới hạn cho phép (10,000 ký tự)." },
        { status: 400 }
      );
    }

    // 1. Kiểm tra Cache Nanaflix (L1 In-Memory + L2 Redis)
    const cacheKey = `tmdb:review_translation:vi:${cleanReviewId}`;
    const cachedTranslation = await cacheService.get<string>(cacheKey);

    if (cachedTranslation && typeof cachedTranslation === "string" && cachedTranslation.trim()) {
      return NextResponse.json(
        {
          success: true,
          reviewId: cleanReviewId,
          translation: cachedTranslation,
          cached: true,
        },
        {
          headers: buildEdgeCacheHeaders(2592000, 86400),
        }
      );
    }

    // 2. Cache miss -> Dịch trực tiếp bằng Google NMT Endpoint
    const translatedText = await translateToVietnamese(cleanText);

    if (!translatedText) {
      return NextResponse.json(
        { error: "Không thể dịch nội dung đánh giá." },
        { status: 500 }
      );
    }

    // 3. Lưu vào hệ thống Cache Nanaflix với TTL 30 ngày
    await cacheService.set(cacheKey, translatedText, TRANSLATION_CACHE_TTL).catch((err) => {
      console.warn(`[TMDB Translation Cache] Failed to save key ${cacheKey}:`, err);
    });

    return NextResponse.json(
      {
        success: true,
        reviewId: cleanReviewId,
        translation: translatedText,
        cached: false,
      },
      {
        headers: buildEdgeCacheHeaders(2592000, 86400),
      }
    );
  } catch (err) {
    console.error("[TMDB Translation API] Error handling request:", err);
    return NextResponse.json(
      {
        error: "Đã xảy ra lỗi khi dịch bài đánh giá.",
      },
      { status: 500 }
    );
  }
}
