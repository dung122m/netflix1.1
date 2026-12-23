/**
 * TMDb Movie Matcher
 * - Đối chiếu phim từ TMDb với nguồn phát PhimAPI / NguonC
 * - Cache L1 RAM từng phim đạt tốc độ 0ms
 * - Hạn chế concurrency và tối ưu timeout
 */

import { cacheService } from "@/lib/cache";
import { normalizeForMatch as cleanStringForMatch, isAsianScript } from "@/lib/stringUtils";
import { checkCandidateTitleMatch, extractPartNumber } from "@/lib/movieTitle";
import { TMDB_GENRE_ID_MAP } from "@/lib/movieMedia";
import { runWithConcurrencyLimit } from "@/lib/asyncPool";
import {
  searchPhimApiByKeyword,
  searchNguonCByKeyword,
  lookupPhimApiByTmdbId,
  lookupPhimApiByImdbId,
} from "@/services/movies/upstreamSearch";
import { TmdbMovieCredit, MatchTmdbOptions } from "./types";
import { fetchTmdbEndpoint, getTmdbPosterUrl } from "../tmdbService";

export { runWithConcurrencyLimit };

interface SingleMovieMatchEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  movie: any | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  movies?: any[];
  expireAt: number;
}

interface SeasonCastCacheEntry {
  ids: Set<number>;
  expireAt: number;
}

export const TMDB_SINGLE_MOVIE_MATCH_CACHE = new Map<number, SingleMovieMatchEntry>();
const TMDB_TV_SEASON_CAST_CACHE = new Map<string, SeasonCastCacheEntry>();
const MAX_SEASON_CAST_CACHE_ENTRIES = 2000;

// Single-Flight Mutex for concurrent individual TMDB movie source probes
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const inFlightSourceProbes = new Map<number | string, Promise<Array<{ candidate: any; matchType: "tmdb_id" | "imdb_id" | "title_year" }>>>();
const inFlightSeasonCast = new Map<string, Promise<Set<number> | null>>();

export function clearTmdbSingleMatchCache(): void {
  TMDB_SINGLE_MOVIE_MATCH_CACHE.clear();
  TMDB_TV_SEASON_CAST_CACHE.clear();
}

function setBoundedSeasonCastCache(key: string, entry: SeasonCastCacheEntry): void {
  if (TMDB_TV_SEASON_CAST_CACHE.size >= MAX_SEASON_CAST_CACHE_ENTRIES) {
    const oldest = TMDB_TV_SEASON_CAST_CACHE.keys().next().value;
    if (oldest) TMDB_TV_SEASON_CAST_CACHE.delete(oldest);
  }
  TMDB_TV_SEASON_CAST_CACHE.set(key, entry);
}

/**
 * Trích xuất số mùa (season) hoặc phần (part) từ metadata TMDb hoặc tên phim nguồn phát.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function extractCandidateSeason(item: any): number | null {
  if (!item) return null;
  const rawSeason = item?.tmdb?.season;
  if (rawSeason !== undefined && rawSeason !== null && rawSeason !== "") {
    const parsedSeason = parseInt(String(rawSeason), 10);
    if (Number.isFinite(parsedSeason) && parsedSeason >= 1) {
      return parsedSeason;
    }
  }
  return extractPartNumber(item.name) ?? extractPartNumber(item.origin_name) ?? extractPartNumber(item.original_name);
}

/**
 * Kiểm tra ứng viên có khớp phần/mùa khi bản thân credit đã ghi rõ số phần hay không.
 */
export function isSeasonConsistentWithCredit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  item: any,
  credit: Pick<TmdbMovieCredit, "title" | "original_title">
): boolean {
  if (!item) return false;
  const itemSeason = extractCandidateSeason(item);
  const creditPart = extractPartNumber(credit.title) ?? extractPartNumber(credit.original_title);
  if (itemSeason !== null && creditPart !== null && itemSeason !== creditPart) {
    return false;
  }
  return true;
}

/**
 * Lấy danh sách TMDb ID của toàn bộ diễn viên và đạo diễn góp mặt trong 1 mùa cụ thể của series TV.
 * Cache 2 tầng (L1 RAM + L2 Redis) theo từng mùa để dùng chung cho mọi diễn viên.
 */
export async function getTmdbTvSeasonCastIds(
  tvId: number,
  seasonNumber: number
): Promise<Set<number> | null> {
  if (!tvId || !Number.isFinite(seasonNumber) || seasonNumber < 1) return null;

  const cacheKey = `${tvId}:${seasonNumber}`;
  const now = Date.now();
  const cached = TMDB_TV_SEASON_CAST_CACHE.get(cacheKey);
  if (cached && cached.expireAt > now) {
    return cached.ids;
  }

  const existing = inFlightSeasonCast.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const kvKey = `tmdb:tv_season_cast_v1:${cacheKey}`;
      try {
        const redisCached = await cacheService.get<number[]>(kvKey);
        if (Array.isArray(redisCached)) {
          const ids = new Set(redisCached);
          setBoundedSeasonCastCache(cacheKey, {
            ids,
            expireAt: Date.now() + 24 * 3600 * 1000,
          });
          return ids;
        }
      } catch {}

      let data = await fetchTmdbEndpoint(`/tv/${tvId}/season/${seasonNumber}/aggregate_credits`);
      if (!data || (!Array.isArray(data.cast) && !Array.isArray(data.crew))) {
        data = await fetchTmdbEndpoint(`/tv/${tvId}/season/${seasonNumber}/credits`);
      }
      if (!data || (!Array.isArray(data.cast) && !Array.isArray(data.crew))) {
        return null;
      }

      const ids = new Set<number>();
      for (const person of [...(Array.isArray(data.cast) ? data.cast : []), ...(Array.isArray(data.crew) ? data.crew : [])]) {
        const pid = Number(person?.id);
        if (Number.isFinite(pid) && pid > 0) {
          ids.add(pid);
        }
      }

      setBoundedSeasonCastCache(cacheKey, {
        ids,
        expireAt: Date.now() + 24 * 3600 * 1000,
      });
      cacheService.set(kvKey, Array.from(ids), 7 * 86400).catch(() => {});

      return ids;
    } catch {
      return null;
    } finally {
      inFlightSeasonCast.delete(cacheKey);
    }
  })();

  inFlightSeasonCast.set(cacheKey, task);
  return task;
}

function getEffectiveCreditYear(credit: Pick<TmdbMovieCredit, "release_date" | "first_credit_air_date" | "media_type">): number | undefined {
  const dateStr =
    credit.media_type === "tv" && credit.first_credit_air_date
      ? credit.first_credit_air_date
      : credit.release_date;
  if (!dateStr) return undefined;
  const parsed = parseInt(dateStr.slice(0, 4), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function scoreTmdbIdCandidate(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  item: any,
  credit: Pick<TmdbMovieCredit, "title" | "original_title" | "release_date" | "first_credit_air_date" | "media_type">
): number {
  let score = 100;
  const itemYear = item?.year ? parseInt(String(item.year), 10) : NaN;
  const effectiveYear = getEffectiveCreditYear(credit);

  if (!isNaN(itemYear) && effectiveYear !== undefined) {
    const diff = Math.abs(itemYear - effectiveYear);
    if (diff === 0) {
      score += 60;
    } else if (diff === 1) {
      score += 35;
    } else {
      score -= diff * 25;
    }
  }

  const itemSeason = extractCandidateSeason(item);
  const creditPart = extractPartNumber(credit.title) ?? extractPartNumber(credit.original_title);
  if (creditPart !== null && itemSeason === creditPart) {
    score += 50;
  } else if ((credit.media_type === "tv" || itemSeason !== null) && !credit.first_credit_air_date) {
    if (itemSeason === 1) score += 20;
  }

  return score;
}

async function filterCandidatesForPerson(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  candidates: any[],
  credit: TmdbMovieCredit,
  actorPersonId?: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any[]> {
  if (!candidates || candidates.length === 0) return [];

  if (!actorPersonId) {
    return [candidates[0]];
  }

  const isTvOrMultiSeason =
    credit.media_type === "tv" ||
    candidates.some((c) => extractCandidateSeason(c) !== null);
  const effectiveYear = getEffectiveCreditYear(credit);
  const seriesFirstYear = credit.release_date ? parseInt(credit.release_date.slice(0, 4), 10) : NaN;

  const hasSeasonAmbiguity =
    candidates.length > 1 ||
    candidates.some((c) => {
      const season = extractCandidateSeason(c);
      const itemYear = c?.year ? parseInt(String(c.year), 10) : NaN;
      return (
        (season !== null && season >= 2) ||
        (effectiveYear !== undefined && !isNaN(itemYear) && Math.abs(itemYear - effectiveYear) >= 2)
      );
    });

  if (!isTvOrMultiSeason || !hasSeasonAmbiguity || !credit.id || credit.id <= 0) {
    return candidates;
  }

  const seasonsToCheck = new Set<number>();
  const resolvedCandidateSeasons = candidates.map((c) => {
    const explicitSeason = extractCandidateSeason(c);
    if (explicitSeason !== null) {
      seasonsToCheck.add(explicitSeason);
      return explicitSeason;
    }
    const itemYear = c?.year ? parseInt(String(c.year), 10) : NaN;
    // Khi nguồn phát không ghi "(Phần 1)" cho mùa đầu tiên (chỉ ghi tên gốc), suy luận Season 1 nếu khớp năm khởi chiếu series
    if (candidates.length > 1 && !isNaN(seriesFirstYear) && !isNaN(itemYear) && Math.abs(itemYear - seriesFirstYear) <= 1) {
      seasonsToCheck.add(1);
      return 1;
    }
    return null;
  });

  const castBySeason = new Map<number, Set<number> | null>();
  await Promise.all(
    Array.from(seasonsToCheck).map(async (seasonNum) => {
      const castIds = await getTmdbTvSeasonCastIds(credit.id, seasonNum);
      castBySeason.set(seasonNum, castIds);
    })
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const verified: any[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const season = resolvedCandidateSeasons[i];
    const itemYear = candidate?.year ? parseInt(String(candidate.year), 10) : NaN;

    if (season !== null) {
      const castIds = castBySeason.get(season) ?? null;
      if (castIds !== null) {
        if (castIds.has(actorPersonId)) {
          verified.push(candidate);
        }
        continue;
      }
    }

    // Fallback an toàn khi TMDb season credits tạm thời không khả dụng: kiểm tra độ khớp năm tham gia credit
    if (effectiveYear !== undefined && !isNaN(itemYear) && Math.abs(itemYear - effectiveYear) > 1) {
      continue;
    }
    verified.push(candidate);
  }

  return verified;
}

/**
 * ĐỐI CHIẾU TMDB MOVIE VỚI PHIMAPI VÀ NGUONC CHẠY SONG SONG
 * ƯU TIÊN MATCH THEO THỨ TỰ:
 * Priority 1: TMDB ID (so khớp tmdb.id)
 * Priority 2: IMDB ID (so khớp imdb.id)
 * Priority 3: Title + Year (tiêu đề khớp + năm trong khoảng ±1)
 */
export async function matchTmdbMoviesWithSources(
  credits: TmdbMovieCredit[],
  maxCheckCount = 80,
  concurrency = 16,
  options?: MatchTmdbOptions
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any[]> {
  if (!credits || credits.length === 0) return [];

  const tStart = performance.now();
  const currentYear = new Date().getFullYear();

  const validCredits = credits.filter((credit) => {
    if (!credit) return false;
    const title = (credit.title || "").trim();
    const origTitle = (credit.original_title || "").trim();
    if (!title && !origTitle) return false;
    if (title.length < 2 && origTitle.length < 2) return false;

    if (credit.release_date) {
      const year = parseInt(credit.release_date.slice(0, 4), 10);
      if (!isNaN(year) && year > currentYear) {
        return false;
      }
    }
    return true;
  });

  const seenTmdbIds = new Set<number | string>();
  const seenTitleYears = new Set<string>();
  const dedupedCredits: TmdbMovieCredit[] = [];

  for (const credit of validCredits) {
    if (!credit) continue;
    if (credit.id && credit.id !== 0) {
      if (seenTmdbIds.has(credit.id)) continue;
      seenTmdbIds.add(credit.id);
      dedupedCredits.push(credit);
    } else {
      const year = credit.release_date ? credit.release_date.slice(0, 4) : "";
      const normTitle = cleanStringForMatch(credit.original_title || credit.title);
      const titleYearKey = `${normTitle}_${year}`;
      if (seenTitleYears.has(titleYearKey)) continue;
      seenTitleYears.add(titleYearKey);
      dedupedCredits.push(credit);
    }
  }

  const candidateCredits = dedupedCredits.slice(0, maxCheckCount);
  const budgetMs = options?.budgetMs;
  const maxMatched = options?.maxMatched;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const matchedMovies: any[] = [];
  const seenSlugs = new Set<string>();
  const now = Date.now();

  const missedL1: TmdbMovieCredit[] = [];
  for (const credit of candidateCredits) {
    const memEntry = TMDB_SINGLE_MOVIE_MATCH_CACHE.get(credit.id);
    if (memEntry && memEntry.expireAt > now) {
      const cachedList =
        Array.isArray(memEntry.movies) && memEntry.movies.length > 0
          ? memEntry.movies
          : memEntry.movie
            ? [memEntry.movie]
            : [];
      if (cachedList.length > 0) {
        const filtered = await filterCandidatesForPerson(
          cachedList,
          credit,
          options?.actorPersonId
        );
        for (const cachedMovie of filtered) {
          if (!cachedMovie.content && !cachedMovie.description) {
            cachedMovie.content = credit.overview || "";
            cachedMovie.description = credit.overview || "";
          }
          if (!seenSlugs.has(cachedMovie.slug)) {
            seenSlugs.add(cachedMovie.slug);
            matchedMovies.push(cachedMovie);
          }
        }
      }
      continue;
    }
    missedL1.push(credit);
  }

  const creditsToFetch: TmdbMovieCredit[] =
    maxMatched && matchedMovies.length >= maxMatched ? [] : missedL1;

  if (creditsToFetch.length > 0) {
    await runWithConcurrencyLimit(creditsToFetch, concurrency, async (credit) => {
      if (maxMatched && matchedMovies.length >= maxMatched) return;
      if (budgetMs && performance.now() - tStart > budgetMs) return;

      const tmdbIdStr = String(credit.id);
      const tmdbYear = getEffectiveCreditYear(credit);
      const cleanOrig = cleanStringForMatch(credit.original_title);
      const cleanVi = cleanStringForMatch(credit.title);
      const cleanEn = cleanStringForMatch(credit.english_title || "");

      const isLatinOriginal =
        credit.original_title && /^[A-Za-z0-9\s\-':,.]+$/.test(credit.original_title);

      const isAsianTitle = isAsianScript;

      const cleanOrigTitle = credit.original_title ? credit.original_title.replace(/[:\-']/g, " ").replace(/\s+/g, " ").trim() : "";
      const cleanViTitle = credit.title ? credit.title.replace(/[:\-']/g, " ").replace(/\s+/g, " ").trim() : "";
      const cleanEnTitle = credit.english_title ? credit.english_title.replace(/[:\-']/g, " ").replace(/\s+/g, " ").trim() : "";

      const searchKeywords: string[] = [];
      const addSearchKw = (kw: string) => {
        const t = kw.trim();
        if (t.length >= 2 && !searchKeywords.includes(t)) {
          searchKeywords.push(t);
        }
      };

      // 1. Tiêu đề tiếng Việt Latinh (không phải chữ Hán/Hàn/Nhật)
      if (cleanViTitle && !isAsianTitle(cleanViTitle)) {
        addSearchKw(cleanViTitle);
      }
      // 2. Tiêu đề tiếng Anh / quốc tế (cực kỳ hiệu quả cho phim châu Á đối chiếu origin_name của PhimAPI & NguonC)
      if (cleanEnTitle) {
        addSearchKw(cleanEnTitle);
      }
      // 3. Tiêu đề gốc Latinh
      if (isLatinOriginal && cleanOrigTitle) {
        addSearchKw(cleanOrigTitle);
      }
      // 4. Chỉ thử tiêu đề chữ tượng hình nếu chưa có từ khóa Latinh (tránh tốn request vô ích trên nguồn VN)
      if (searchKeywords.length === 0) {
        if (cleanViTitle && isAsianTitle(cleanViTitle)) {
          addSearchKw(cleanViTitle);
        }
        if (cleanOrigTitle && !isLatinOriginal) {
          addSearchKw(cleanOrigTitle);
        }
      }

      if (searchKeywords.length === 0) {
        TMDB_SINGLE_MOVIE_MATCH_CACHE.set(credit.id, { movie: null, expireAt: now + 12 * 3600 * 1000 });
        return;
      }

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const trySearchAllMatches = async (searchKw: string): Promise<Array<{ candidate: any; matchType: "tmdb_id" | "imdb_id" | "title_year" }>> => {
          if (!searchKw || searchKw.length < 2) return [];

          // Chạy song song PhimAPI và NguonC để giảm một nửa thời gian chờ khi credit miss trên PhimAPI
          const [phimApiItems, nguonCItems] = await Promise.all([
            searchPhimApiByKeyword(searchKw, { limit: 6, timeoutMs: 1300 }),
            searchNguonCByKeyword(searchKw, { timeoutMs: 1300 }),
          ]);

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const collected: Array<{ candidate: any; matchType: "tmdb_id" | "imdb_id" | "title_year" }> = [];
          const seenCandidateSlugs = new Set<string>();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const pushCandidate = (item: any, matchType: "tmdb_id" | "imdb_id" | "title_year") => {
            if (!item?.slug || seenCandidateSlugs.has(item.slug)) return;
            seenCandidateSlugs.add(item.slug);
            collected.push({ candidate: item, matchType });
          };

          // Priority 1: Lấy toàn bộ ứng viên trùng tmdb.id (giữ đủ các mùa/phần của TV series để lọc theo cast)
          const tmdbMatchedCandidates = phimApiItems
            .filter(
              (item) =>
                item?.tmdb?.id &&
                String(item.tmdb.id) === tmdbIdStr &&
                isSeasonConsistentWithCredit(item, credit)
            )
            .sort((a, b) => scoreTmdbIdCandidate(b, credit) - scoreTmdbIdCandidate(a, credit));

          for (const item of tmdbMatchedCandidates) {
            pushCandidate(item, "tmdb_id");
          }

          if (collected.length === 0 && credit.imdb_id) {
            const imdbMatchedCandidates = phimApiItems
              .filter(
                (item) =>
                  item?.imdb?.id &&
                  String(item.imdb.id) === credit.imdb_id &&
                  isSeasonConsistentWithCredit(item, credit)
              )
              .sort((a, b) => scoreTmdbIdCandidate(b, credit) - scoreTmdbIdCandidate(a, credit));

            for (const item of imdbMatchedCandidates) {
              pushCandidate(item, "imdb_id");
            }
          }

          if (collected.length === 0) {
            for (const item of phimApiItems) {
              const itemTmdbId = item?.tmdb?.id ? String(item.tmdb.id).trim() : "";
              if (
                tmdbIdStr &&
                itemTmdbId &&
                /^\d+$/.test(itemTmdbId) &&
                itemTmdbId !== tmdbIdStr
              ) {
                continue;
              }

              const isMatch = checkCandidateTitleMatch(
                item.name,
                item.origin_name,
                item.year ? parseInt(String(item.year), 10) : undefined,
                cleanOrig,
                cleanVi,
                tmdbYear,
                credit.title,
                credit.original_title,
                cleanEn
              );

              if (isMatch && isSeasonConsistentWithCredit(item, credit)) {
                pushCandidate(item, "title_year");
              }
            }
          }

          if (collected.length === 0 && nguonCItems.length > 0) {
            for (const nc of nguonCItems) {
              const ncTmdbId = nc?.tmdb?.id ? String(nc.tmdb.id).trim() : "";
              if (
                tmdbIdStr &&
                ncTmdbId &&
                /^\d+$/.test(ncTmdbId) &&
                ncTmdbId !== tmdbIdStr
              ) {
                continue;
              }

              const isMatch = checkCandidateTitleMatch(
                nc.name,
                nc.original_name,
                nc.year ? parseInt(String(nc.year), 10) : undefined,
                cleanOrig,
                cleanVi,
                tmdbYear,
                credit.title,
                credit.original_title,
                cleanEn
              );

              if (isMatch && isSeasonConsistentWithCredit(nc, credit)) {
                pushCandidate(nc, "title_year");
              }
            }
          }

          return collected;
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tryDirectIdLookup = async (): Promise<Array<{ candidate: any; matchType: "tmdb_id" | "imdb_id" | "title_year" }>> => {
          const mediaType = credit.media_type === "tv" ? "tv" : "movie";
          const [byTmdb, byImdb] = await Promise.all([
            lookupPhimApiByTmdbId(credit.id, mediaType, 1100),
            credit.imdb_id ? lookupPhimApiByImdbId(credit.imdb_id, 1100) : Promise.resolve(null),
          ]);
          const directHits = [
            byTmdb ? { item: byTmdb, matchType: "tmdb_id" as const } : null,
            byImdb ? { item: byImdb, matchType: "imdb_id" as const } : null,
          ].filter((x): x is { item: Record<string, unknown>; matchType: "tmdb_id" | "imdb_id" } => Boolean(x));

          for (const { item, matchType } of directHits) {
            if (!item?.slug || !isSeasonConsistentWithCredit(item, credit)) continue;
            const idMatchesTmdb = item?.tmdb && typeof item.tmdb === "object" && "id" in item.tmdb && String((item.tmdb as { id?: unknown }).id) === tmdbIdStr;
            const idMatchesImdb = credit.imdb_id && item?.imdb && typeof item.imdb === "object" && "id" in item.imdb && String((item.imdb as { id?: unknown }).id).toLowerCase() === credit.imdb_id.toLowerCase();
            if (idMatchesTmdb || idMatchesImdb) {
              return [{ candidate: item, matchType }];
            }
          }
          return [];
        };

        let probePromise = inFlightSourceProbes.get(credit.id);
        if (!probePromise) {
          probePromise = (async () => {
            // Với phim lẻ (movie): dò thẳng /tmdb/movie/{id} và /imdb/title/{id} trước (nhanh & chuẩn 100%).
            // Với TV series (nhiều mùa): ưu tiên keyword search trước để gom đủ các mùa cho actor filter, miss mới fallback ID.
            if (credit.media_type !== "tv") {
              const directRes = await tryDirectIdLookup();
              if (directRes.length > 0) return directRes;
            }
            for (const kw of searchKeywords.slice(0, 2)) {
              if (budgetMs && performance.now() - tStart > budgetMs) break;
              const res = await trySearchAllMatches(kw);
              if (res.length > 0) return res;
            }
            if (credit.media_type === "tv" && (!budgetMs || performance.now() - tStart <= budgetMs)) {
              const directFallback = await tryDirectIdLookup();
              if (directFallback.length > 0) return directFallback;
            }
            return [];
          })().finally(() => {
            inFlightSourceProbes.delete(credit.id);
          });
          inFlightSourceProbes.set(credit.id, probePromise);
        }

        const matchResults = await probePromise;

        if (matchResults.length > 0) {
          let synchronizedPoster = credit.poster_path
            ? `https://image.tmdb.org/t/p/w500${credit.poster_path}`
            : "";

          const withinBudget = !budgetMs || performance.now() - tStart <= budgetMs;
          const firstCandidate = matchResults[0].candidate;
          if (!synchronizedPoster && credit.id && !firstCandidate.poster_url && !firstCandidate.thumb_url && withinBudget) {
            try {
              const fetched = await getTmdbPosterUrl(credit.id, credit.media_type || "movie");
              if (fetched) {
                synchronizedPoster = fetched;
              }
            } catch {
              // Safe skip
            }
          }

          const formattedList = matchResults.map(({ candidate: matchedCandidate, matchType }) => {
            const posterImg =
              synchronizedPoster ||
              matchedCandidate.poster_url ||
              matchedCandidate.thumb_url ||
              "";

            const tmdbBackdrop = credit.backdrop_path
              ? `https://image.tmdb.org/t/p/w1280${credit.backdrop_path}`
              : "";

            const thumbImg =
              tmdbBackdrop ||
              matchedCandidate.thumb_url ||
              matchedCandidate.poster_url ||
              posterImg;

            const candidateSeason = extractCandidateSeason(matchedCandidate);

            return {
              _id: matchedCandidate._id || matchedCandidate.id || matchedCandidate.slug,
              name: matchedCandidate.name || credit.title,
              slug: matchedCandidate.slug,
              origin_name: matchedCandidate.origin_name || credit.original_title || matchedCandidate.name,
              content: matchedCandidate.content || matchedCandidate.description || credit.overview || "",
              description: matchedCandidate.description || matchedCandidate.content || credit.overview || "",
              poster_url: posterImg,
              thumb_url: thumbImg,
              backdrop_url: tmdbBackdrop || matchedCandidate.backdrop_url || matchedCandidate.backdropUrl || undefined,
              backdrop_path: credit.backdrop_path || undefined,
              year: matchedCandidate.year || tmdbYear,
              time: matchedCandidate.time || "",
              type: matchedCandidate.type || (credit.media_type === "tv" ? "series" : (credit.media_type === "movie" ? "single" : "")),
              episode_current: matchedCandidate.episode_current || (credit.media_type === "tv" ? "Tập mới" : ""),
              episode_total: matchedCandidate.episode_total || matchedCandidate.total_episodes || "",
              quality: matchedCandidate.quality || "HD",
              lang: matchedCandidate.lang || matchedCandidate.language || "Vietsub",
              category:
                Array.isArray(matchedCandidate.category) && matchedCandidate.category.length > 0
                  ? matchedCandidate.category
                  : Array.isArray(credit.genre_ids) && credit.genre_ids.length > 0
                  ? credit.genre_ids
                      .map((id) => TMDB_GENRE_ID_MAP[Number(id)])
                      .filter(Boolean)
                      .map((name) => ({ id: "", name, slug: "" }))
                  : [],
              country:
                Array.isArray(matchedCandidate.country) && matchedCandidate.country.length > 0
                  ? matchedCandidate.country
                  : [],
              actor: Array.isArray(matchedCandidate.actor) ? matchedCandidate.actor : [],
              director: Array.isArray(matchedCandidate.director) ? matchedCandidate.director : [],
              genre_ids: credit.genre_ids || matchedCandidate.genre_ids || undefined,
              original_language: credit.original_language || matchedCandidate.original_language || undefined,
              tmdb: {
                id: tmdbIdStr,
                ...(candidateSeason !== null ? { season: candidateSeason } : {}),
                vote_average: credit.vote_average ?? matchedCandidate.tmdb?.vote_average ?? 0,
                vote_count: credit.vote_count ?? matchedCandidate.tmdb?.vote_count ?? 0,
                popularity: credit.popularity ?? matchedCandidate.tmdb?.popularity ?? 0,
                genre_ids: credit.genre_ids || matchedCandidate.tmdb?.genre_ids,
                original_language: credit.original_language || matchedCandidate.tmdb?.original_language,
              },
              vote_average: credit.vote_average ?? matchedCandidate.tmdb?.vote_average ?? matchedCandidate.vote_average ?? 0,
              vote_count: credit.vote_count ?? matchedCandidate.tmdb?.vote_count ?? matchedCandidate.vote_count ?? 0,
              popularity: credit.popularity ?? matchedCandidate.tmdb?.popularity ?? matchedCandidate.popularity ?? 0,
              view: matchedCandidate.view ?? matchedCandidate.views ?? credit.vote_count ?? Math.round((credit.popularity || 0) * 100) ?? 0,
              modified: matchedCandidate.modified,
              isActorFilmography: options?.isActorFilmography === true,
              matchBy: matchType,
              ...(typeof matchedCandidate.trailer_url === "string" && matchedCandidate.trailer_url.trim()
                ? { trailer_url: matchedCandidate.trailer_url.trim() }
                : {}),
            };
          });

          TMDB_SINGLE_MOVIE_MATCH_CACHE.set(credit.id, {
            movie: formattedList[0],
            movies: formattedList,
            expireAt: now + 60 * 60 * 1000,
          });

          const verifiedMovies = await filterCandidatesForPerson(
            formattedList,
            credit,
            options?.actorPersonId
          );
          for (const formattedMovie of verifiedMovies) {
            if (!seenSlugs.has(formattedMovie.slug)) {
              seenSlugs.add(formattedMovie.slug);
              matchedMovies.push(formattedMovie);
            }
          }
        } else {
          TMDB_SINGLE_MOVIE_MATCH_CACHE.set(credit.id, {
            movie: null,
            movies: [],
            expireAt: now + 12 * 3600 * 1000,
          });
        }
      } catch {
        // Skip individual errors
      }
    });
  }

  const tEnd = performance.now();
  console.log(
    `[TMDB Perf] Matched ${matchedMovies.length}/${candidateCredits.length} movies in ${(tEnd - tStart).toFixed(0)}ms (L1/L2 Hits: ${candidateCredits.length - creditsToFetch.length}, Probes: ${creditsToFetch.length})`
  );

  const isFilmography = options?.isActorFilmography === true;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return matchedMovies.map((m: any) => ({
    ...m,
    isActorFilmography: isFilmography,
  }));
}
