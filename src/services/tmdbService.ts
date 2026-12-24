/* eslint-disable @typescript-eslint/no-explicit-any */
import { cacheService } from "@/lib/cache";
import { normalizeForMatch } from "@/lib/stringUtils";
import { translateToVietnamese } from "@/lib/translate";
import {
  extractPartNumber,
  normalizeTitleCore,
  ROMAN_NUMERALS,
  checkCandidateTitleMatch,
} from "@/lib/movieTitle";

export { extractPartNumber, normalizeTitleCore, ROMAN_NUMERALS, checkCandidateTitleMatch };

// Types, domain utilities & modularized sub-services
import type { TmdbPerson, TmdbPersonDetail, TmdbMovieCredit, MatchTmdbOptions } from "./tmdb/types";
import { setBoundedMap, normalizeTmdbLookupMediaType, type CacheEntry } from "./tmdb/utils";
import {
  isCorruptedTmdbId,
  isTmdbPayloadMatchingMovie,
  sanitizeMovieAltNames,
  type MovieIdentity,
  type TmdbMetadataPayload,
} from "./tmdb/tmdbSanityGuard";
import {
  runWithConcurrencyLimit,
  matchTmdbMoviesWithSources,
  clearTmdbSingleMatchCache,
  TMDB_SINGLE_MOVIE_MATCH_CACHE,
} from "./tmdb/movieMatcher";

export type { TmdbPerson, TmdbPersonDetail, TmdbMovieCredit, MatchTmdbOptions, CacheEntry, MovieIdentity };
export {
  setBoundedMap,
  normalizeTmdbLookupMediaType,
  isCorruptedTmdbId,
  isTmdbPayloadMatchingMovie,
  sanitizeMovieAltNames,
  runWithConcurrencyLimit,
  matchTmdbMoviesWithSources,
  clearTmdbSingleMatchCache,
  TMDB_SINGLE_MOVIE_MATCH_CACHE,
};

// =========================================================================
// CẤU HÌNH TMDB API (LẤY TỪ BIẾN MÔI TRƯỜNG, BẢO MẬT PHÍA SERVER)
// =========================================================================
const TMDB_API_KEY =
  process.env.TMDB_API_KEY ||
  process.env.NEXT_PUBLIC_TMDB_API_KEY ||
  "3fd2be6f0c70a2a598f084ddfb75487c";

export const TMDB_BASE_URL = "https://api.themoviedb.org/3";
export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

// 5. CACHE BACKDROP CHO HERO BANNER (24h RAM L1, 14 ngày L2 Upstash Redis)
const TMDB_BACKDROP_CACHE = new Map<string, { url: string | null; expireAt: number }>();

export async function getTmdbBackdropUrl(
  tmdbId: string | number | undefined | null,
  type: string = "movie"
): Promise<string | null> {
  if (!tmdbId) return null;
  const cleanId = String(tmdbId).trim();
  if (!cleanId || cleanId === "0" || cleanId === "null" || cleanId === "undefined") return null;

  const cleanType = type === "tv" || type === "series" ? "tv" : "movie";
  const cacheKey = `${cleanType}:${cleanId}`;

  const now = Date.now();
  const memoryHit = TMDB_BACKDROP_CACHE.get(cacheKey);
  if (memoryHit && memoryHit.expireAt > now) {
    return memoryHit.url;
  }

  try {
    const data = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}`, 86400);
    const backdropUrl = data?.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${data.backdrop_path}`
      : null;

    setBoundedMap(TMDB_BACKDROP_CACHE, cacheKey, {
      url: backdropUrl,
      expireAt: now + (backdropUrl ? 24 * 3600 * 1000 : 3600 * 1000),
    });

    return backdropUrl;
  } catch (err) {
    console.warn(`[TMDB] Error fetching backdrop for ${cleanType}/${cleanId}:`, err);
    return null;
  }
}

// 5.0 CACHE POSTER & BACKDROP TMDB CHO THẺ PHIM (24h RAM L1, Next.js Data Cache 24h)
interface TmdbMediaImagesEntry {
  posterUrl: string | null;
  backdropUrl: string | null;
  title?: string | null;
  originalTitle?: string | null;
  altTitles?: string[];
  releaseDate?: string | null;
}

function pickBestAppendImagePath(
  images?: Array<{ file_path?: string; iso_639_1?: string | null }>
): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const preferredLangs = ["vi", "en", null, ""];
  for (const lang of preferredLangs) {
    const match = images.find((img) => img?.file_path && (img.iso_639_1 ?? null) === lang);
    if (match?.file_path) return match.file_path;
  }
  return images.find((img) => img?.file_path)?.file_path || null;
}

const TMDB_MEDIA_IMAGES_CACHE = new Map<
  string,
  TmdbMediaImagesEntry & { expireAt: number }
>();
const inFlightTmdbIdImages = new Map<string, Promise<TmdbMediaImagesEntry>>();

const TMDB_META_CACHE = new Map<string, { data: TmdbMetadataPayload; expireAt: number }>();
const TMDB_IMDB_FIND_CACHE = new Map<
  string,
  { data: { id: string; type: "movie" | "tv"; meta: TmdbMetadataPayload } | null; expireAt: number }
>();

/**
 * Quy đổi IMDb ID (`tt...`) sang TMDB ID & metadata thông qua endpoint `/find/{imdb_id}?external_source=imdb_id`.
 */
export async function resolveTmdbIdFromImdbId(
  imdbId: string | number | undefined | null,
  preferredType: string = "movie",
  externalSignal?: AbortSignal
): Promise<{ id: string; type: "movie" | "tv"; meta: TmdbMetadataPayload } | null> {
  if (!imdbId || externalSignal?.aborted) return null;
  const cleanImdb = String(imdbId).trim().toLowerCase();
  if (!/^tt\d+$/.test(cleanImdb)) return null;

  const cleanType = normalizeTmdbLookupMediaType(preferredType);
  const cacheKey = `${cleanImdb}:${cleanType}`;
  const memHit = TMDB_IMDB_FIND_CACHE.get(cacheKey);
  if (memHit && memHit.expireAt > Date.now()) {
    return memHit.data;
  }

  const kvKey = `tmdb:imdb_find:v1:${cleanImdb}:${cleanType}`;
  try {
    const redisHit = await cacheService.get<{ id: string; type: "movie" | "tv"; meta: TmdbMetadataPayload } | null>(kvKey);
    if (redisHit && redisHit.id) {
      setBoundedMap(TMDB_IMDB_FIND_CACHE, cacheKey, {
        data: redisHit,
        expireAt: Date.now() + 24 * 3600 * 1000,
      });
      return redisHit;
    }
  } catch {}

  try {
    const data = await fetchTmdbEndpoint(`/find/${encodeURIComponent(cleanImdb)}?external_source=imdb_id`, 86400 * 30, externalSignal);
    const movieHit = Array.isArray(data?.movie_results) ? data.movie_results[0] : null;
    const tvHit = Array.isArray(data?.tv_results) ? data.tv_results[0] : null;
    const picked = cleanType === "tv" ? (tvHit || movieHit) : (movieHit || tvHit);
    if (picked?.id) {
      const resolvedType: "movie" | "tv" = picked === tvHit ? "tv" : "movie";
      const result = {
        id: String(picked.id),
        type: resolvedType,
        meta: {
          id: picked.id,
          title: picked.title,
          name: picked.name,
          original_title: picked.original_title,
          original_name: picked.original_name,
          release_date: picked.release_date,
          first_air_date: picked.first_air_date,
        } satisfies TmdbMetadataPayload,
      };
      setBoundedMap(TMDB_IMDB_FIND_CACHE, cacheKey, {
        data: result,
        expireAt: Date.now() + 24 * 3600 * 1000,
      });
      cacheService.set(kvKey, result, 30 * 86400).catch(() => {});
      return result;
    }
  } catch {}
  return null;
}

export async function getTmdbBasicMetadata(
  tmdbId: string | number | undefined | null,
  type: string = "movie",
  externalSignal?: AbortSignal
): Promise<TmdbMetadataPayload | null> {
  if (!tmdbId || externalSignal?.aborted) return null;
  const cleanId = String(tmdbId).trim();
  if (!cleanId || !/^\d+$/.test(cleanId) || cleanId === "0") return null;

  const cleanType = normalizeTmdbLookupMediaType(type);
  const cacheKey = `meta:${cleanType}:${cleanId}`;

  const memoryHit = TMDB_META_CACHE.get(cacheKey);
  if (memoryHit && memoryHit.expireAt > Date.now()) {
    return memoryHit.data;
  }

  try {
    const data = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}`, 86400 * 30, externalSignal);
    if (data?.id) {
      const meta: TmdbMetadataPayload = {
        id: data.id,
        title: data.title,
        name: data.name,
        original_title: data.original_title,
        original_name: data.original_name,
        release_date: data.release_date,
        first_air_date: data.first_air_date,
      };
      setBoundedMap(TMDB_META_CACHE, cacheKey, {
        data: meta,
        expireAt: Date.now() + 24 * 3600 * 1000,
      });
      return meta;
    }
  } catch {
    // Graceful fallback nếu TMDb lỗi
  }
  return null;
}

const TMDB_OVERVIEW_VI_CACHE_TTL = 30 * 86400; // 30 ngày trên Redis DB 3 (tmdb:*)

/**
 * Lấy tóm tắt nội dung phim tiếng Việt từ TMDb khi nguồn PhimAPI/NguonC bỏ trống content.
 * - Ưu tiên overview bản `vi-VN` của TMDb.
 * - Nếu trống, lấy bản `en-US` và dịch 1 lần sang tiếng Việt rồi cache Redis 30 ngày.
 */
export async function getTmdbOverviewInVietnamese(
  tmdbId: string | number | undefined | null,
  type: string = "movie",
  externalSignal?: AbortSignal
): Promise<string | null> {
  if (!tmdbId || externalSignal?.aborted) return null;
  const cleanId = String(tmdbId).trim();
  if (!cleanId || !/^\d+$/.test(cleanId) || cleanId === "0") return null;

  const cleanType = normalizeTmdbLookupMediaType(type);
  const kvKey = `tmdb:overview_vi:${cleanType}:${cleanId}:v1`;

  try {
    const cached = await cacheService.get<string>(kvKey);
    if (typeof cached === "string" && cached.trim()) {
      return cached.trim();
    }
  } catch {
    // Graceful fallback
  }

  try {
    const viData = await fetchTmdbEndpoint(
      `/${cleanType}/${cleanId}?language=vi-VN`,
      TMDB_OVERVIEW_VI_CACHE_TTL,
      externalSignal
    );
    const viOverview =
      typeof viData?.overview === "string" ? viData.overview.trim() : "";
    if (viOverview) {
      cacheService.set(kvKey, viOverview, TMDB_OVERVIEW_VI_CACHE_TTL).catch(() => {});
      return viOverview;
    }

    const enData = await fetchTmdbEndpoint(
      `/${cleanType}/${cleanId}?language=en-US`,
      TMDB_OVERVIEW_VI_CACHE_TTL,
      externalSignal
    );
    const enOverview =
      typeof enData?.overview === "string" ? enData.overview.trim() : "";
    if (!enOverview) return null;

    try {
      const translated = await translateToVietnamese(enOverview);
      if (translated) {
        cacheService.set(kvKey, translated, TMDB_OVERVIEW_VI_CACHE_TTL).catch(() => {});
        return translated;
      }
    } catch {
      // Nếu dịch lỗi tạm thời, fallback về bản gốc tiếng Anh (không cache đè bản dịch lỗi)
    }

    return enOverview;
  } catch {
    return null;
  }
}

function awaitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal, fallback?: T): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    if (fallback !== undefined) return Promise.resolve(fallback);
    return Promise.reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      if (fallback !== undefined) {
        resolve(fallback);
      } else {
        reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      }
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

export async function getTmdbMediaImagesById(
  tmdbId: string | number | undefined | null,
  type: string = "movie",
  externalSignal?: AbortSignal,
  expectedMovie?: MovieIdentity
): Promise<{ posterUrl: string | null; backdropUrl: string | null }> {
  if (!tmdbId || externalSignal?.aborted) return { posterUrl: null, backdropUrl: null };
  const cleanId = String(tmdbId).trim();
  if (!cleanId || cleanId === "0" || cleanId === "null" || cleanId === "undefined") {
    return { posterUrl: null, backdropUrl: null };
  }

  // Chống nhiễm độc TMDb ID rác từ upstream (vd: Flight Risk 1126166 gán nhầm cho phim Việt Nam)
  if (expectedMovie && isCorruptedTmdbId(cleanId, expectedMovie)) {
    return { posterUrl: null, backdropUrl: null };
  }

  const cleanType = normalizeTmdbLookupMediaType(type);
  const validateExpected = (entry: TmdbMediaImagesEntry): boolean => {
    if (!expectedMovie || (!entry.title && !entry.originalTitle && !entry.releaseDate)) {
      return true;
    }
    const matches = isTmdbPayloadMatchingMovie(
      {
        title: entry.title || undefined,
        original_title: entry.originalTitle || undefined,
        alternative_titles: entry.altTitles,
        release_date: entry.releaseDate || undefined,
      },
      expectedMovie
    );
    if (!matches) {
      console.warn(
        `[TMDB Sanity Guard] Rejected mismatched tmdbId ${cleanId} for "${expectedMovie.name || expectedMovie.title}" (${expectedMovie.year}) -> TMDb title: "${entry.title || entry.originalTitle}", release_date: "${entry.releaseDate}"`
      );
    }
    return matches;
  };

  const cacheKey = `v5:${cleanType}:${cleanId}`;
  const redisKey = `tmdb:images:v3:${cleanType}:${cleanId}`;

  const now = Date.now();
  const memoryHit = TMDB_MEDIA_IMAGES_CACHE.get(cacheKey);
  if (memoryHit && memoryHit.expireAt > now) {
    if (!validateExpected(memoryHit)) {
      return { posterUrl: null, backdropUrl: null };
    }
    return { posterUrl: memoryHit.posterUrl, backdropUrl: memoryHit.backdropUrl };
  }

  try {
    const redisHit = await cacheService.get<TmdbMediaImagesEntry>(redisKey);
    if (redisHit && typeof redisHit === "object") {
      setBoundedMap(TMDB_MEDIA_IMAGES_CACHE, cacheKey, {
        posterUrl: redisHit.posterUrl ?? null,
        backdropUrl: redisHit.backdropUrl ?? null,
        title: redisHit.title ?? null,
        originalTitle: redisHit.originalTitle ?? null,
        altTitles: redisHit.altTitles,
        releaseDate: redisHit.releaseDate ?? null,
        expireAt: Date.now() + (redisHit.posterUrl ? 24 * 3600 * 1000 : 120 * 1000),
      });
      if (!validateExpected(redisHit)) {
        return { posterUrl: null, backdropUrl: null };
      }
      return { posterUrl: redisHit.posterUrl ?? null, backdropUrl: redisHit.backdropUrl ?? null };
    }
  } catch {
    // Graceful fallback nếu Redis timeout
  }

  const resolveTask = async (): Promise<TmdbMediaImagesEntry> => {
    const existingFlight = inFlightTmdbIdImages.get(cacheKey);
    if (existingFlight) {
      return awaitWithAbort(existingFlight, externalSignal, { posterUrl: null, backdropUrl: null });
    }

    const task = (async (): Promise<TmdbMediaImagesEntry> => {
      try {
        // 1 request duy nhất lấy cả metadata + poster vi/en/null + backdrop + tên tiếng Anh (giảm 3x độ trễ & 66% số request)
        const query = "language=vi-VN&append_to_response=images,translations&include_image_language=vi,en,null";
        let data = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}?${query}`, 86400, externalSignal);

        // Nếu không tìm thấy theo cleanType (404), thử qua altType (movie <-> tv)
        if (!data?.id && !externalSignal?.aborted) {
          const altType = cleanType === "tv" ? "movie" : "tv";
          const altData = await fetchTmdbEndpoint(`/${altType}/${cleanId}?${query}`, 86400, externalSignal);
          if (altData?.id) {
            data = altData;
          }
        }

        const posterPath = data?.poster_path || pickBestAppendImagePath(data?.images?.posters);
        const backdropPath = data?.backdrop_path || pickBestAppendImagePath(data?.images?.backdrops);
        const altTitles: string[] = Array.isArray(data?.translations?.translations)
          ? data.translations.translations
              .filter((t: { iso_639_1?: string; data?: { title?: string; name?: string } }) =>
                t?.iso_639_1 === "en" || t?.iso_639_1 === "vi"
              )
              .map((t: { data?: { title?: string; name?: string } }) => t?.data?.title || t?.data?.name)
              .filter((s: unknown): s is string => typeof s === "string" && s.trim().length >= 2)
          : [];

        const entry: TmdbMediaImagesEntry = {
          posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : null,
          backdropUrl: backdropPath ? `https://image.tmdb.org/t/p/w780${backdropPath}` : null,
          title: data?.title || data?.name || null,
          originalTitle: data?.original_title || data?.original_name || null,
          altTitles: altTitles.length > 0 ? altTitles : undefined,
          releaseDate: data?.release_date || data?.first_air_date || null,
        };

        if (!externalSignal?.aborted || entry.posterUrl) {
          setBoundedMap(TMDB_MEDIA_IMAGES_CACHE, cacheKey, {
            ...entry,
            expireAt: Date.now() + (entry.posterUrl ? 24 * 3600 * 1000 : 120 * 1000),
          });
          const redisTtl = entry.posterUrl ? 30 * 86400 : 3600;
          cacheService.set(redisKey, entry, redisTtl).catch(() => {});
        }

        return entry;
      } catch (err) {
        if (!externalSignal?.aborted) {
          console.warn(`[TMDB] Error fetching poster for ${cleanType}/${cleanId}:`, err);
        }
        return { posterUrl: null, backdropUrl: null };
      } finally {
        inFlightTmdbIdImages.delete(cacheKey);
      }
    })();

    inFlightTmdbIdImages.set(cacheKey, task);
    return awaitWithAbort(task, externalSignal, { posterUrl: null, backdropUrl: null });
  };

  const resolved = await resolveTask();
  if (!validateExpected(resolved)) {
    return { posterUrl: null, backdropUrl: null };
  }
  return { posterUrl: resolved.posterUrl, backdropUrl: resolved.backdropUrl };
}

export async function getTmdbPosterUrl(
  tmdbId: string | number | undefined | null,
  type: string = "movie"
): Promise<string | null> {
  const res = await getTmdbMediaImagesById(tmdbId, type);
  return res.posterUrl;
}

const TMDB_TITLE_POSTER_CACHE = new Map<string, { posterUrl: string | null; backdropUrl: string | null; expireAt: number }>();

const NOISE_TAGS_REGEX = /\s*\[(?:Vietsub|Thuyết Minh|Lồng Tiếng|Full HD|HD|Cam|Bản Đẹp|Trailer|Raw)[^\]]*\]|\s*\((?:Vietsub|Thuyết Minh|Lồng Tiếng|Full HD|HD|Cam|Bản Đẹp|Trailer|Raw)[^)]*\)/gi;
const SEASON_TAGS_REGEX = /\s*\((?:Phần|Season|SS|Part)\s*\d+[^)]*\)|\s*(?:Phần|Season|SS|Part)\s*\d+/gi;
const YEAR_PARENS_REGEX = /\s*\((?:19\d{2}|20\d{2})\)|\s*\[(?:19\d{2}|20\d{2})\]/g;
const EPISODE_TAGS_REGEX = /\s*-\s*Tập\s*\d+|\s*Tập\s*\d+|\s*-\s*Bản Full/gi;

function extractTitleVariants(text: string): string[] {
  if (!text) return [];
  const res: string[] = [];
  const add = (s: string) => {
    const trimmed = (s || "").trim().replace(/\s+/g, " ");
    if (
      trimmed.length >= 2 &&
      !/^\d+$/.test(trimmed) &&
      !/^(thuyet minh|vietsub|long tieng|ban dep|full hd|trailer)$/i.test(trimmed) &&
      !res.includes(trimmed)
    ) {
      res.push(trimmed);
    }
  };

  const cleaned = text
    .replace(NOISE_TAGS_REGEX, "")
    .replace(SEASON_TAGS_REGEX, "")
    .replace(YEAR_PARENS_REGEX, "")
    .replace(EPISODE_TAGS_REGEX, "")
    .trim();

  add(cleaned);

  // Tên phụ trong ngoặc đơn (thường là tên tiếng Anh hoặc tên gốc của phim)
  const matches = text.match(/\(([^)]+)\)/g);
  if (matches) {
    for (const m of matches) {
      const inside = m.slice(1, -1).trim();
      add(inside);
    }
  }

  // Tách theo dấu gạch chéo `/` (e.g. "Bok-soo's Back / My Strange Hero")
  if (cleaned.includes("/")) {
    const parts = cleaned.split("/").map((p) => p.trim()).filter(Boolean);
    for (const p of parts) add(p);
  }

  // Tách theo dấu hai chấm `:` nếu có phụ đề dài
  if (cleaned.includes(":")) {
    const parts = cleaned.split(":").map((p) => p.trim()).filter(Boolean);
    if (parts[0] && parts[0].length >= 3) add(parts[0]);
    if (parts[1] && parts[1].length >= 3) add(parts[1]);
  }

  const noParens = cleaned.replace(/\([^)]*\)/g, "").trim();
  add(noParens);
  add(text);

  return res;
}

interface TmdbCandidateOptions {
  originalQuery?: string;
  currentVariant?: string;
  expectedCountry?: string;
  isVietnamese?: boolean;
}

function pickBestTmdbCandidate(
  results: any[],
  targetType: string,
  targetYear?: number | string,
  options?: TmdbCandidateOptions
): any | null {
  if (!Array.isArray(results) || results.length === 0) return null;

  const valid = results.filter((r) => r && (r.poster_path || r.backdrop_path));
  if (valid.length === 0) return null;

  const parsedYear = targetYear ? parseInt(String(targetYear).trim(), 10) : null;
  const originalQuery = options?.originalQuery?.trim().toLowerCase() || "";
  const normQuery = normalizeForMatch(originalQuery);
  const currentVariant = options?.currentVariant?.trim().toLowerCase() || "";
  const normVariant = normalizeForMatch(currentVariant);
  const isVietnamese = options?.isVietnamese ?? (
    options?.expectedCountry === "VN" ||
    (options?.expectedCountry ? options.expectedCountry.toLowerCase().includes("viet") : false)
  );

  const scored = valid.map((r) => {
    let score = 0;
    const origLang = (r.original_language || "").toLowerCase();
    const originCountries: string[] = Array.isArray(r.origin_country)
      ? r.origin_country.map((c: string) => String(c).toUpperCase())
      : [];
    const isCandidateVietnamese = origLang === "vi" || originCountries.includes("VN");

    const itemType = r.media_type || (r.first_air_date ? "tv" : "movie");
    if (itemType === targetType) score += 60;
    else score += 30; // Nhiều phim bộ/anime bị gán nhầm loại, cho 30 điểm thay vì 0

    // Title similarity scoring
    const titleCandidates = [r.title, r.name, r.original_title, r.original_name]
      .filter((t): t is string => typeof t === "string" && t.trim().length > 0);

    const viDiacriticRegex = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
    const normDia = (s: string) =>
      s
        .normalize("NFC")
        .toLowerCase()
        .replace(/ỳ/g, "ì")
        .replace(/ý/g, "í")
        .replace(/ỷ/g, "ỉ")
        .replace(/ỹ/g, "ĩ")
        .replace(/ỵ/g, "ị")
        .replace(/y/g, "i")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();

    const diaQuery = normDia(originalQuery);
    const diaVariant = normDia(currentVariant);
    const queryHasVi = viDiacriticRegex.test(originalQuery) || viDiacriticRegex.test(currentVariant);

    let bestTitleSim = 0;
    if (normQuery || normVariant) {
      for (const candTitle of titleCandidates) {
        const normCand = normalizeForMatch(candTitle);
        if (!normCand) continue;
        const candHasVi = viDiacriticRegex.test(candTitle);
        const diaCand = normDia(candTitle);

        if (queryHasVi && candHasVi) {
          if (diaCand && (diaCand === diaQuery || (diaVariant && diaCand === diaVariant))) {
            bestTitleSim = Math.max(bestTitleSim, 120);
          } else if (
            diaCand &&
            ((diaQuery && (diaCand.includes(diaQuery) || diaQuery.includes(diaCand))) ||
              (diaVariant && (diaCand.includes(diaVariant) || diaVariant.includes(diaCand))))
          ) {
            bestTitleSim = Math.max(bestTitleSim, 70);
          }
          continue;
        }

        if (normCand === normQuery || (normVariant && normCand === normVariant)) {
          bestTitleSim = Math.max(bestTitleSim, 120);
        } else if (
          (normQuery && (normCand.includes(normQuery) || normQuery.includes(normCand))) ||
          (normVariant && (normCand.includes(normVariant) || normVariant.includes(normCand)))
        ) {
          bestTitleSim = Math.max(bestTitleSim, 70);
        }
      }
    }
    if (bestTitleSim <= 0) {
      return { item: r, score: -1000 };
    }
    score += bestTitleSim;

    const relDate = r.release_date || r.first_air_date || "";
    if (parsedYear && relDate) {
      const itemYear = parseInt(relDate.slice(0, 4), 10);
      if (!isNaN(itemYear)) {
        const diff = Math.abs(itemYear - parsedYear);
        if (diff === 0) score += 80;
        else if (diff === 1) score += 40;
        else if (itemType === "tv" && parsedYear >= itemYear) {
          // TV Series: Các season sau chiếu nhiều năm sau Season 1 (first_air_date)
          score += 20;
        } else if (bestTitleSim >= 100) {
          // Tên phim khớp chính xác nhưng năm upload nguồn lệch năm công chiếu
          score -= 10;
        } else if (diff > 3) {
          score -= 60;
        }
      }
    } else if (parsedYear && !relDate) {
      if (bestTitleSim >= 100 && isCandidateVietnamese) {
        // Phim Việt Nam khớp tên chính xác nhưng TMDb chưa điền release_date/first_air_date
        score -= 20;
      } else if ((r.vote_count || 0) < 2) {
        score -= 220;
      } else {
        score -= 60;
      }
    }

    if ((r.vote_count || 0) === 0 && (!r.overview || typeof r.overview !== "string" || r.overview.trim().length === 0)) {
      if (!(bestTitleSim >= 100 && isCandidateVietnamese)) {
        score -= 50;
      }
    }

    if (r.poster_path) score += 30;
    score += Math.min(40, Math.log10((r.vote_count || 0) + 1) * 10);
    score += Math.min(20, (r.popularity || 0) / 10);

    // Strict country / language protection:
    if (isVietnamese) {
      if (isCandidateVietnamese) {
        score += 80;
      } else {
        // TUYỆT ĐỐI không cho phép phim nước ngoài ghép vào phim Việt Nam
        score -= 300;
      }
    }

    return { item: r, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < 50) {
    return null;
  }
  return best.item;
}

export interface TmdbTitlePosterResult {
  posterUrl: string | null;
  backdropUrl: string | null;
  title?: string;
  originalTitle?: string;
  releaseDate?: string;
}

const inFlightTmdbTitlePoster = new Map<string, Promise<TmdbTitlePosterResult>>();

export async function searchTmdbPosterByTitle(
  query: string,
  year?: number | string,
  type: string = "movie",
  externalSignal?: AbortSignal,
  expectedCountry?: string
): Promise<TmdbTitlePosterResult> {
  if (!query || typeof query !== "string" || externalSignal?.aborted) {
    return { posterUrl: null, backdropUrl: null };
  }
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2) return { posterUrl: null, backdropUrl: null };

  const cleanType = normalizeTmdbLookupMediaType(type);
  const cacheKey = `v4:${cleanQuery}|${year || ""}|${cleanType}|${expectedCountry || ""}`.toLowerCase();
  const cleanQueryNorm = cleanQuery.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 48);
  const redisKey = `tmdb:poster:v4:${cleanQueryNorm}:${year || ""}:${cleanType}:${expectedCountry || ""}`;

  const now = Date.now();
  const memHit = TMDB_TITLE_POSTER_CACHE.get(cacheKey);
  if (memHit && memHit.expireAt > now) {
    return { posterUrl: memHit.posterUrl, backdropUrl: memHit.backdropUrl };
  }

  try {
    const redisHit = await cacheService.get<{ posterUrl: string | null; backdropUrl: string | null }>(redisKey);
    if (redisHit && typeof redisHit === "object") {
      setBoundedMap(TMDB_TITLE_POSTER_CACHE, cacheKey, {
        posterUrl: redisHit.posterUrl ?? null,
        backdropUrl: redisHit.backdropUrl ?? null,
        expireAt: Date.now() + (redisHit.posterUrl ? 24 * 3600 * 1000 : 120 * 1000),
      });
      return { posterUrl: redisHit.posterUrl ?? null, backdropUrl: redisHit.backdropUrl ?? null };
    }
  } catch {
    // Graceful fallback nếu Redis timeout
  }

  const existingFlight = inFlightTmdbTitlePoster.get(cacheKey);
  if (existingFlight) {
    return awaitWithAbort(existingFlight, externalSignal, { posterUrl: null, backdropUrl: null });
  }

  const variants = extractTitleVariants(cleanQuery).slice(0, 4);
  const candidateOptions: TmdbCandidateOptions = {
    originalQuery: cleanQuery,
    expectedCountry,
  };

  const task = (async (): Promise<TmdbTitlePosterResult> => {
    let result: TmdbTitlePosterResult = {
      posterUrl: null,
      backdropUrl: null,
    };

    try {
      for (let i = 0; i < variants.length; i++) {
        if (externalSignal?.aborted) break;
        const v = variants[i];
        const candidateOptionsForVariant: TmdbCandidateOptions = {
          ...candidateOptions,
          currentVariant: v,
        };
        // 1. Thử search/multi (bao quát cả movie và tv series/anime, match cả tên gốc và tên tiếng Việt)
        try {
          const endpointMulti = `/search/multi?query=${encodeURIComponent(v)}&include_adult=false`;
          const dataMulti = await fetchTmdbEndpoint(endpointMulti, 86400, externalSignal);
          const bestMulti = pickBestTmdbCandidate(dataMulti?.results, cleanType, year, candidateOptionsForVariant);
          if (bestMulti?.poster_path) {
            result = {
              posterUrl: `https://image.tmdb.org/t/p/w500${bestMulti.poster_path}`,
              backdropUrl: bestMulti.backdrop_path ? `https://image.tmdb.org/t/p/w1280${bestMulti.backdrop_path}` : null,
              title: bestMulti.title || bestMulti.name,
              originalTitle: bestMulti.original_title || bestMulti.original_name,
              releaseDate: bestMulti.release_date || bestMulti.first_air_date,
            };
            break;
          }
        } catch {}

        // 2. Fallback search/multi với language=vi-VN (cho phim có bản dịch tiếng Việt)
        if (i < 2 && !externalSignal?.aborted) {
          try {
            const endpointMultiVi = `/search/multi?query=${encodeURIComponent(v)}&language=vi-VN&include_adult=false`;
            const dataMultiVi = await fetchTmdbEndpoint(endpointMultiVi, 86400, externalSignal);
            const bestMultiVi = pickBestTmdbCandidate(dataMultiVi?.results, cleanType, year, candidateOptionsForVariant);
            if (bestMultiVi?.poster_path) {
              result = {
                posterUrl: `https://image.tmdb.org/t/p/w500${bestMultiVi.poster_path}`,
                backdropUrl: bestMultiVi.backdrop_path ? `https://image.tmdb.org/t/p/w1280${bestMultiVi.backdrop_path}` : null,
                title: bestMultiVi.title || bestMultiVi.name,
                originalTitle: bestMultiVi.original_title || bestMultiVi.original_name,
                releaseDate: bestMultiVi.release_date || bestMultiVi.first_air_date,
              };
              break;
            }
          } catch {}
        }
      }

      if (!externalSignal?.aborted || result.posterUrl) {
        setBoundedMap(TMDB_TITLE_POSTER_CACHE, cacheKey, {
          posterUrl: result.posterUrl,
          backdropUrl: result.backdropUrl,
          expireAt: Date.now() + (result.posterUrl ? 24 * 3600 * 1000 : 120 * 1000),
        });
        const redisTtl = result.posterUrl ? 30 * 86400 : 3600;
        cacheService.set(redisKey, result, redisTtl).catch(() => {});
      }

      return result;
    } finally {
      inFlightTmdbTitlePoster.delete(cacheKey);
    }
  })();

  inFlightTmdbTitlePoster.set(cacheKey, task);
  return task;
}

// 5.1 CACHE CLEARLOGO TRONG SUỐT CHO MOVIE DETAIL (24h L1 RAM, 30 ngày L2 Upstash)
const TMDB_LOGO_CACHE = new Map<string, { url: string | null; expireAt: number }>();

export interface TmdbImageLogo {
  aspect_ratio: number;
  height: number;
  iso_639_1: string | null;
  file_path: string;
  vote_average: number;
  vote_count: number;

  width: number;
}

export async function getTmdbMovieLogo(
  tmdbId: string | number | undefined | null,
  type: string = "movie"
): Promise<string | null> {
  if (!tmdbId) return null;
  const cleanId = String(tmdbId).trim();
  if (!cleanId || cleanId === "0" || cleanId === "null" || cleanId === "undefined") return null;

  const cleanType =
    type === "tv" || type === "series" || type === "phim-bo" || type === "tvshows" ? "tv" : "movie";
  const cacheKey = `${cleanType}:${cleanId}`;
  const now = Date.now();

  const memHit = TMDB_LOGO_CACHE.get(cacheKey);
  if (memHit && memHit.expireAt > now) {
    return memHit.url;
  }

  const kvKey = `tmdb:logo:v2:${cleanType}:${cleanId}`;
  const logoUrl = await cacheService.fetchOrSet<string | null>(
    kvKey,
    async () => {
      try {
        // 1. Gọi endpoint images với ngôn ngữ vi, en và null
        const data = await fetchTmdbEndpoint(
          `/${cleanType}/${cleanId}/images?include_image_language=vi,en,null`
        );
        const logos: TmdbImageLogo[] = Array.isArray(data?.logos) ? data.logos : [];

        if (logos.length === 0) return null;

        // 3. Lọc các logo hợp lệ: định dạng png/svg, tỷ lệ ngang hợp lý, độ phân giải tối thiểu
        const validLogos = logos.filter((l) => {
          if (!l || !l.file_path) return false;
          const fp = l.file_path.toLowerCase();
          const isTransparentFormat = fp.endsWith(".png") || fp.endsWith(".svg");
          // Lọc aspect ratio ngang chuẩn (tránh poster bị tag nhầm thành logo)
          const isHorizontal = l.aspect_ratio >= 0.8 && l.aspect_ratio <= 8.0;
          const isGoodResolution = (l.width || 0) >= 120 && (l.height || 0) >= 30;
          return isTransparentFormat && isHorizontal && isGoodResolution;
        });

        if (validLogos.length === 0) return null;

        // 4. Sắp xếp theo thứ tự ưu tiên:
        // Priority 1: Tiếng Việt (vi)
        // Priority 2: Tiếng Anh (en)
        // Priority 3: Không phân biệt ngôn ngữ (null / khác)
        // Tie-breaker: Vote cao hơn hoặc độ phân giải cao hơn
        validLogos.sort((a, b) => {
          const getLangScore = (lang: string | null) => {
            if (lang === "vi") return 300;
            if (lang === "en") return 200;
            if (lang === null || !lang) return 100;
            return 50;
          };
          const scoreA = getLangScore(a.iso_639_1) + (a.vote_average || 0) * 5 + (a.width > 300 ? 10 : 0);
          const scoreB = getLangScore(b.iso_639_1) + (b.vote_average || 0) * 5 + (b.width > 300 ? 10 : 0);
          return scoreB - scoreA;
        });

        const best = validLogos[0];
        if (best && best.file_path) {
          return `https://image.tmdb.org/t/p/w500${best.file_path}`;
        }
        return null;
      } catch (err) {
        console.warn(`[TMDB] Error fetching logo for ${cleanType}/${cleanId}:`, err);
        return null;
      }
    },
    30 * 86400 // 30 ngày trên Upstash KV
  );

  setBoundedMap(TMDB_LOGO_CACHE, cacheKey, {
    url: logoUrl,
    expireAt: now + (logoUrl ? 24 * 3600 * 1000 : 3600 * 1000),
  }, 1500);

  return logoUrl;
}

// 5.2 CACHE TRAILER CHÍNH THỨC TỪ TMDB (24h L1 RAM, 7 ngày L2 KV)
const TMDB_TRAILER_CACHE = new Map<string, { url: string | null; expireAt: number }>();

export async function getTmdbTrailerUrl(
  tmdbId: string | number | undefined | null,
  type: string = "movie"
): Promise<string | null> {
  if (!tmdbId) return null;
  const cleanId = String(tmdbId).trim();
  if (!cleanId || cleanId === "0" || cleanId === "null" || cleanId === "undefined") return null;

  const cleanType =
    type === "tv" || type === "series" || type === "phim-bo" || type === "tvshows" ? "tv" : "movie";
  const cacheKey = `${cleanType}:${cleanId}`;

  const now = Date.now();
  const memoryHit = TMDB_TRAILER_CACHE.get(cacheKey);
  if (memoryHit && memoryHit.expireAt > now) {
    return memoryHit.url;
  }

  const kvKey = `tmdb:trailer:v2:${cleanType}:${cleanId}`;
  const trailerUrl = await cacheService.fetchOrSet<string | null>(
    kvKey,
    async () => {
      try {
        const data = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}/videos?include_video_language=vi,en,null`);
        const videos = Array.isArray(data?.results) ? data.results : [];

        const ytVideos = videos.filter((v: any) => v.site === "YouTube" && v.key);
        if (ytVideos.length === 0) return null;

        // Ưu tiên Trailer Tiếng Việt chính thức -> Trailer Tiếng Anh chính thức -> Bất kỳ Trailer -> Teaser
        const viOfficial = ytVideos.find((v: any) => v.type === "Trailer" && v.official && v.iso_639_1 === "vi");
        const enOfficial = ytVideos.find((v: any) => v.type === "Trailer" && v.official);
        const anyOfficial = ytVideos.find((v: any) => v.official);
        const anyTrailer = ytVideos.find((v: any) => v.type === "Trailer");
        const anyTeaser = ytVideos.find((v: any) => v.type === "Teaser");

        const best = viOfficial || enOfficial || anyOfficial || anyTrailer || anyTeaser || ytVideos[0];
        if (best?.key) {
          return `https://www.youtube.com/watch?v=${best.key}`;
        }
        return null;
      } catch (err) {
        console.warn(`[TMDB] Error fetching trailer for ${cleanType}/${cleanId}:`, err);
        return null;
      }
    },
    7 * 86400 // 7 ngày trên Upstash KV
  );

  setBoundedMap(TMDB_TRAILER_CACHE, cacheKey, {
    url: trailerUrl,
    expireAt: now + (trailerUrl ? 24 * 3600 * 1000 : 3600 * 1000),
  }, 1500);

  return trailerUrl;
}

export async function searchTmdbTrailerByTitle(
  query: string,
  year?: number | string,
  type: string = "movie"
): Promise<string | null> {
  if (!query || typeof query !== "string") return null;
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2) return null;

  const cleanType =
    type === "tv" || type === "series" || type === "phim-bo" || type === "tvshows" ? "tv" : "movie";
  const searchYear = year ? `&year=${year}` : "";
  const endpoint = `/search/${cleanType}?query=${encodeURIComponent(cleanQuery)}${searchYear}&language=vi-VN`;

  try {
    const data = await fetchTmdbEndpoint(endpoint, 86400);
    const results = Array.isArray(data?.results) ? data.results : [];
    if (results.length > 0 && results[0]?.id) {
      return await getTmdbTrailerUrl(results[0].id, cleanType);
    }
  } catch {}
  return null;
}

// 6. CACHE REVIEWS KHÁN GIẢ TMDB (24h L1 RAM, 14 ngày L2 Upstash)
const TMDB_REVIEWS_CACHE = new Map<string, { data: TmdbReview[]; expireAt: number }>();

export interface TmdbReview {
  id: string;
  author: string;
  author_name?: string;
  author_username?: string;
  author_avatar?: string | null;
  rating?: number | null;
  content: string;
  created_at: string;
  url: string;
}

export async function getTmdbReviews(
  tmdbId: string | number | undefined | null,
  type: string = "movie"
): Promise<TmdbReview[]> {
  if (!tmdbId) return [];
  const cleanId = String(tmdbId).trim();
  if (!cleanId || cleanId === "0" || cleanId === "null" || cleanId === "undefined") return [];

  const cleanType = type === "tv" || type === "series" ? "tv" : "movie";
  const cacheKey = `${cleanType}:${cleanId}`;
  const now = Date.now();

  const memHit = TMDB_REVIEWS_CACHE.get(cacheKey);
  if (memHit && memHit.expireAt > now) {
    return memHit.data;
  }

  const kvKey = `tmdb:reviews:v2:${cleanType}:${cleanId}`;
  const reviews = await cacheService.fetchOrSet<TmdbReview[]>(
    kvKey,
    async () => {
      try {
        const res = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}/reviews?page=1`);
        if (!res?.results || !Array.isArray(res.results)) return [];

        const items: TmdbReview[] = res.results.slice(0, 10).map((r: any) => {
          let avatar = r.author_details?.avatar_path || null;
          if (avatar && typeof avatar === "string") {
            if (avatar.startsWith("/https://") || avatar.startsWith("/http://")) {
              avatar = avatar.slice(1);
            } else if (avatar.startsWith("/")) {
              avatar = `https://image.tmdb.org/t/p/w185${avatar}`;
            }
          }
          return {
            id: r.id || String(Math.random()),
            author: r.author || r.author_details?.username || "Khán giả TMDB",
            author_name: r.author_details?.name || undefined,
            author_username: r.author_details?.username || undefined,
            author_avatar: avatar,
            rating: typeof r.author_details?.rating === "number" ? r.author_details.rating : null,
            content: (r.content || "").trim(),
            created_at: r.created_at || new Date().toISOString(),
            url: r.url || `https://www.themoviedb.org/${cleanType}/${cleanId}`,
          };
        });

        return items;
      } catch (err) {
        console.warn(`[TMDB] Error fetching reviews for ${cleanType}/${cleanId}:`, err);
        return [];
      }
    },
    14 * 86400 // 14 ngày
  );

  setBoundedMap(TMDB_REVIEWS_CACHE, cacheKey, {
    data: reviews || [],
    expireAt: now + 24 * 3600 * 1000,
  }, 1000);

  return reviews || [];
}

// 7. CACHE DÀN DIỄN VIÊN & NHÂN VẬT (24h L1 RAM, 30 ngày L2 Upstash)
const TMDB_CAST_CACHE = new Map<string, { data: TmdbCastMember[]; expireAt: number }>();

export interface TmdbCastMember {
  id: number;
  name: string;
  original_name?: string;
  character?: string;
  profile_path?: string | null;
  known_for_department?: string;
  order?: number;
}

export async function getTmdbMovieCredits(
  tmdbId: string | number | undefined | null,
  type: string = "movie",
  expectedMovie?: MovieIdentity
): Promise<TmdbCastMember[]> {
  if (!tmdbId) return [];
  const cleanId = String(tmdbId).trim();
  if (!cleanId || cleanId === "0" || cleanId === "null" || cleanId === "undefined") return [];

  // Chống nhiễm độc TMDb ID rác từ upstream (vd: Flight Risk 1126166 gán nhầm cho phim Việt Nam)
  if (expectedMovie && isCorruptedTmdbId(cleanId, expectedMovie)) {
    return [];
  }

  const cleanType =
    type === "tv" || type === "series" || type === "phim-bo" || type === "tvshows" ? "tv" : "movie";

  // Xác thực ngữ nghĩa đối chiếu chéo metadata thực tế từ TMDb nếu truyền expectedMovie
  if (expectedMovie) {
    const meta = await getTmdbBasicMetadata(cleanId, cleanType);
    if (meta && !isTmdbPayloadMatchingMovie(meta, expectedMovie)) {
      console.warn(
        `[TMDB Sanity Guard] Rejected credits for mismatched tmdbId ${cleanId} on "${expectedMovie.name || expectedMovie.title}" (${expectedMovie.year})`
      );
      return [];
    }
  }

  const cacheKey = `${cleanType}:${cleanId}`;
  const now = Date.now();

  const memHit = TMDB_CAST_CACHE.get(cacheKey);
  if (memHit && memHit.expireAt > now) {
    return memHit.data;
  }

  const kvKey = `tmdb:credits:v3:${cleanType}:${cleanId}`;
  const castList = await cacheService.fetchOrSet<TmdbCastMember[]>(
    kvKey,
    async () => {
      try {
        // 1. Thử lấy credits với ngôn ngữ tiếng Việt
        let res = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}/credits?language=vi-VN`);
        if (!res?.cast || !Array.isArray(res.cast) || res.cast.length === 0) {
          // 2. Fallback sang tiếng Anh / gốc
          res = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}/credits`);
        }
        // 3. Đối với TV series, nếu /credits rỗng thì tra cứu qua /aggregate_credits (nơi TMDB lưu danh sách diễn viên toàn bộ các mùa)
        if ((!res?.cast || !Array.isArray(res.cast) || res.cast.length === 0) && cleanType === "tv") {
          res = await fetchTmdbEndpoint(`/tv/${cleanId}/aggregate_credits?language=vi-VN`);
          if (!res?.cast || !Array.isArray(res.cast) || res.cast.length === 0) {
            res = await fetchTmdbEndpoint(`/tv/${cleanId}/aggregate_credits`);
          }
        }

        // Tuyệt đối KHÔNG tráo sang altType (movie <-> tv) bằng cùng số ID!
        if (!res?.cast || !Array.isArray(res.cast)) return [];

        const validCast: TmdbCastMember[] = res.cast
          .filter((c: any) => c && c.name && typeof c.name === "string" && c.name.trim())
          .slice(0, 15)
          .map((c: any, index: number) => ({
            id: Number(c.id) || index,
            name: String(c.name).trim(),
            original_name: c.original_name ? String(c.original_name).trim() : undefined,
            character: c.character
              ? String(c.character).trim()
              : c.roles?.[0]?.character
              ? String(c.roles[0].character).trim()
              : "",
            profile_path: c.profile_path ? `https://image.tmdb.org/t/p/w276_and_h350_face${c.profile_path}` : null,
            known_for_department: c.known_for_department || "Acting",
            order: typeof c.order === "number" ? c.order : index,
          }));

        return validCast;
      } catch (err) {
        console.warn(`[TMDB] Error fetching credits for ${cleanType}/${cleanId}:`, err);
        return [];
      }
    },
    30 * 86400 // 30 ngày trên Upstash KV
  );

  setBoundedMap(TMDB_CAST_CACHE, cacheKey, {
    data: castList || [],
    expireAt: now + 24 * 3600 * 1000,
  }, 1500);

  return castList || [];
}

// 8. CACHE ĐỀ XUẤT PHIM TƯƠNG TỰ TỪ TMDB (24h L1 RAM, 14 ngày L2 Upstash)
const TMDB_RECOMMENDATIONS_CACHE = new Map<string, { data: any[]; expireAt: number }>();

export async function getTmdbMovieRecommendations(
  tmdbId: string | number | undefined | null,
  type: string = "movie",
  excludeSlug?: string | string[],
  limit: number = 12
): Promise<any[]> {
  if (!tmdbId) return [];
  const cleanId = String(tmdbId).trim();
  if (!cleanId || cleanId === "0" || cleanId === "null" || cleanId === "undefined") return [];

  const cleanType =
    type === "tv" || type === "series" || type === "phim-bo" || type === "tvshows" ? "tv" : "movie";
  const cacheKey = `${cleanType}:${cleanId}`;
  const now = Date.now();

  const filterExcludes = (list: any[]) => {
    if (!excludeSlug) return list.slice(0, limit);
    const exSet = new Set(Array.isArray(excludeSlug) ? excludeSlug : [excludeSlug]);
    return list.filter((m: any) => !exSet.has(m?.slug)).slice(0, limit);
  };

  const memHit = TMDB_RECOMMENDATIONS_CACHE.get(cacheKey);
  if (memHit && memHit.expireAt > now) {
    return filterExcludes(memHit.data);
  }

  const kvKey = `tmdb:recommendations:v2:${cleanType}:${cleanId}`;
  const matchedMovies = await cacheService.fetchOrSet<any[]>(
    kvKey,
    async () => {
      try {
        // 1. Thử lấy danh sách recommendations trước (ưu tiên số 1)
        const res = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}/recommendations?language=vi-VN&page=1`);
        const results = Array.isArray(res?.results) ? res.results : [];

        // 2. Nếu recommendations rỗng hoặc ít hơn 6 phim, bổ sung / fallback từ endpoint similar (ưu tiên số 2)
        if (results.length < 6) {
          const simRes = await fetchTmdbEndpoint(`/${cleanType}/${cleanId}/similar?language=vi-VN&page=1`);
          const simResults = Array.isArray(simRes?.results) ? simRes.results : [];
          const existingIds = new Set(results.map((r: any) => r?.id).filter(Boolean));
          for (const s of simResults) {
            if (s?.id && !existingIds.has(s.id)) {
              existingIds.add(s.id);
              results.push(s);
            }
          }
        }

        if (results.length === 0) return [];

        // Lọc top 15 - 20 candidates TMDB chất lượng nhất, loại bỏ phim tương lai
        const currentYear = new Date().getFullYear();
        const seenIds = new Set<number>();
        const candidateCredits: TmdbMovieCredit[] = [];

        for (const item of results) {
          if (!item || !item.id || seenIds.has(item.id)) continue;
          seenIds.add(item.id);

          const releaseDate = item.release_date || item.first_air_date || "";
          if (releaseDate) {
            const y = parseInt(releaseDate.slice(0, 4), 10);
            if (!isNaN(y) && y > currentYear + 1) continue;
          }

          candidateCredits.push({
            id: item.id,
            title: item.title || item.name || "",
            original_title: item.original_title || item.original_name || item.title || item.name || "",
            release_date: releaseDate,
            vote_average: Number(item.vote_average || 0),
            vote_count: Number(item.vote_count || 0),
            popularity: Number(item.popularity || 0),
            poster_path: item.poster_path || null,
            backdrop_path: item.backdrop_path || null,
            overview: item.overview || "",
            media_type: item.media_type || (item.first_air_date ? "tv" : "movie"),
            genre_ids: Array.isArray(item.genre_ids) ? item.genre_ids : undefined,
            original_language: item.original_language || undefined,
          });

          if (candidateCredits.length >= 14) break;
        }

        if (candidateCredits.length === 0) return [];

        // 4. Đối chiếu candidate TMDB với catalog Nanaflix (PhimAPI/NguonC)
        // Ưu tiên: 1. TMDB ID -> 2. IMDb ID -> 3. Title + Year match
        const matched = await matchTmdbMoviesWithSources(candidateCredits, candidateCredits.length, 10);
        return matched || [];
      } catch (err) {
        console.warn(`[TMDB] Error fetching recommendations for ${cleanType}/${cleanId}:`, err);
        return [];
      }
    },
    14 * 86400 // 14 ngày trên Upstash KV
  );

  setBoundedMap(TMDB_RECOMMENDATIONS_CACHE, cacheKey, {
    data: matchedMovies || [],
    expireAt: now + 24 * 3600 * 1000,
  }, 1500);

  const list = matchedMovies || [];
  return filterExcludes(list);
}

// DNS IP cache nhằm khắc phục việc một số nhà mạng VNPT/Viettel chặn hoặc lỗi phân giải api.themoviedb.org
let cachedTmdbIp: string | null = null;
let lastIpResolveTime = 0;

async function resolveTmdbIp(): Promise<string> {
  const now = Date.now();
  if (cachedTmdbIp && now - lastIpResolveTime < 3600000) {
    return cachedTmdbIp;
  }
  if (typeof window === "undefined") {
    try {
      const dnsModule = await import("dns");
      const resolver = new dnsModule.promises.Resolver();
      resolver.setServers(["8.8.8.8", "1.1.1.1"]);
      const ips = await resolver.resolve4("api.themoviedb.org");
      if (ips && ips.length > 0) {
        cachedTmdbIp = ips[0];
        lastIpResolveTime = now;
        return cachedTmdbIp;
      }
    } catch {}
  }
  return "api.themoviedb.org";
}

const inFlightTmdbEndpoint = new Map<string, Promise<any>>();

/**
 * Gọi TMDB API bền bỉ và tối ưu:
 * 1. Thử fetch chuẩn của Node/Next.js có next.revalidate.
 * 2. Chỉ fallback sang DNS Google 8.8.8.8 + https agent khi gặp lỗi mạng/DNS thực sự (không chạy lại khi server đã trả HTTP 4xx/5xx).
 */
export async function fetchTmdbEndpoint(
  endpointPath: string,
  revalidateSeconds = 3600,
  externalSignal?: AbortSignal
): Promise<any> {
  if (externalSignal?.aborted) return null;

  const existingFlight = inFlightTmdbEndpoint.get(endpointPath);
  if (existingFlight) {
    return awaitWithAbort(existingFlight, externalSignal, null);
  }

  const sep = endpointPath.includes("?") ? "&" : "?";
  const authQuery = TMDB_API_KEY ? `api_key=${TMDB_API_KEY}` : "";
  const fullRelativePath = `${endpointPath}${sep}${authQuery}`;
  const fullUrl = `${TMDB_BASE_URL}${fullRelativePath}`;

  const task = (async (): Promise<any> => {
    let shouldFallbackDns = false;

    // 1. Thử gọi native fetch
    try {
      const headers: Record<string, string> = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Nanaflix/1.0",
        Accept: "application/json",
      };
      if (TMDB_API_KEY && TMDB_API_KEY.startsWith("eyJ")) {
        headers["Authorization"] = `Bearer ${TMDB_API_KEY}`;
      }

      const res = await fetch(fullUrl, {
        headers,
        signal: AbortSignal.timeout(3000),
        next: { revalidate: revalidateSeconds },
      });
      if (res.ok) {
        return await res.json();
      }
      // Server đã phản hồi HTTP (404, 400, 401, 429...) -> trả null ngay, không fallback DNS/HTTPS lặp lại
      return null;
    } catch (err: any) {
      const msg = String(err?.message || "");
      const causeCode = String(err?.cause?.code || err?.code || "");
      const causeMsg = String(err?.cause?.message || "");
      const combined = `${msg} ${causeCode} ${causeMsg}`;
      const isTimeout = err?.name === "TimeoutError" || msg.includes("aborted due to timeout");
      const isDnsOrNetworkBlock =
        !isTimeout &&
        (combined.includes("ENOTFOUND") ||
          combined.includes("EAI_AGAIN") ||
          combined.includes("ECONNREFUSED") ||
          combined.includes("ECONNRESET") ||
          combined.includes("fetch failed"));

      shouldFallbackDns = isDnsOrNetworkBlock;
      if (!isDnsOrNetworkBlock && !isTimeout) {
        console.warn("[TMDB] Native fetch error:", msg);
      }
    }

    // 2. Fallback sang https qua Resolved IP với Google/Cloudflare DNS (chỉ khi gặp lỗi DNS/network block)
    if (shouldFallbackDns && typeof window === "undefined") {
      try {
        const httpsModule = await import("https");
        const ip = await Promise.race([
          resolveTmdbIp(),
          new Promise<string>((resolve) => setTimeout(() => resolve("api.themoviedb.org"), 1500)),
        ]);

        return await new Promise((resolve, reject) => {
          const reqHeaders: Record<string, string> = {
            Host: "api.themoviedb.org",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Nanaflix/1.0",
            Accept: "application/json",
            Connection: "close",
          };
          if (TMDB_API_KEY && TMDB_API_KEY.startsWith("eyJ")) {
            reqHeaders["Authorization"] = `Bearer ${TMDB_API_KEY}`;
          }

          const req = httpsModule.request(
            {
              host: ip,
              path: `/3${fullRelativePath}`,
              headers: reqHeaders,
              servername: "api.themoviedb.org",
              method: "GET",
              agent: false,
            },
            (res: any) => {
              let body = "";
              res.on("data", (chunk: any) => (body += chunk));
              res.on("end", () => {
                try {
                  if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(body));
                  } else {
                    resolve(null);
                  }
                } catch (parseErr) {
                  reject(parseErr);
                }
              });
            }
          );

          req.on("error", (err: any) => {
            reject(err);
          });
          req.setTimeout(2500, () => {
            req.destroy();
            reject(new Error("TMDB HTTPS request timeout"));
          });
          req.end();
        });
      } catch {}
    }

    return null;
  })();

  const sharedTask = task.finally(() => {
    inFlightTmdbEndpoint.delete(endpointPath);
  });
  inFlightTmdbEndpoint.set(endpointPath, sharedTask);
  return awaitWithAbort(sharedTask, externalSignal, null);
}

// =========================================================================
// PERSON & ARTIST FILMOGRAPHY SERVICES (DELEGATED TO MODULAR SUB-SERVICES)
// =========================================================================
export {
  searchTmdbPerson,
  getTmdbPersonDetail,
  getTmdbPersonMovieCredits,
  getActorFilmographyFromTmdb,
  getDirectorFilmographyFromTmdb,
} from "./tmdb/personService";

export type { TmdbRankType } from "./tmdb/tmdbRankingService";
export {
  getTmdbRankedMovies,
  getTmdbTrendingMovies,
  searchTmdbMedia,
  discoverTmdbConceptMovies,
} from "./tmdb/tmdbRankingService";
