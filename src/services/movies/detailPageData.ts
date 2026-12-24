import { cache } from "react";
import {
  movieApi,
  deduplicateServerEpisodes,
  filterDualServers,
  TransientMovieDetailError,
} from "@/services/movies/service";
import { cacheService } from "@/lib/cache";
import { setBoundedMap } from "@/lib/boundedMap";
import { encodeStreamUrl } from "@/lib/streamCrypto";
import { canServerUseNanaflixPlayer } from "@/components/cinema/cinemaStreamHelpers";
import {
  buildMovieDescriptionFallback,
  pickBestMovieImage,
  pickBestMoviePoster,
  pickBestMovieThumb,
  formatCountryName,
  getCanonicalGenreSlug,
  getCanonicalCountrySlug,
  isSlowProviderSourceUrl,
} from "@/lib/movieMedia";
import { cleanHtmlText } from "@/lib/cleanHtml";
import { findEpisodeMatch } from "@/lib/formatEpisode";
import {
  getTmdbTrailerUrl,
  searchTmdbTrailerByTitle,
  getTmdbMediaImagesById,
  searchTmdbPosterByTitle,
  getTmdbBasicMetadata,
  getTmdbOverviewInVietnamese,
  resolveTmdbIdFromImdbId,
  getTmdbMovieCredits,
  type TmdbCastMember,
} from "@/services/tmdbService";
import {
  isCorruptedTmdbId,
  isTmdbPayloadMatchingMovie,
  sanitizeMovieAltNames,
} from "@/services/tmdb/tmdbSanityGuard";

export interface NamedSlugItem {
  name: string;
  slug?: string;
}

export interface NormalizedEpisodeItem {
  name: string;
  slug: string;
  link_embed: string;
  link_m3u8: string;
  m3u8?: string;
  file?: string;
  [key: string]: unknown;
}

export interface NormalizedEpisodeServer {
  server_name: string;
  server_data: NormalizedEpisodeItem[];
}

export interface RawCategoryGroup {
  group?: { name?: string };
  list?: Array<{ id?: string; name: string; slug?: string }>;
}

export interface RawEpisodeItem {
  name?: string;
  slug?: string;
  link_embed?: string;
  link_m3u8?: string;
  m3u8?: string;
  file?: string;
}

export interface RawEpisodeServer {
  server_name?: string;
  server_data?: RawEpisodeItem[];
}

export interface MovieDetailRecord {
  slug: string;
  name?: string;
  title?: string;
  origin_name?: string;
  original_name?: string;
  alternative_names?: string[] | string;
  content?: string;
  description?: string;
  year?: number | string;
  time?: string | number;
  lang?: string;
  quality?: string;
  type?: string;
  status?: string;
  episode_current?: string;
  episode_total?: number | string;
  actor?: string[] | string;
  casts?: string[] | string;
  actors?: string[] | string;
  director?: string[] | string;
  directors?: string[] | string;
  category?: NamedSlugItem[] | Record<string, RawCategoryGroup>;
  genre?: string;
  country?: NamedSlugItem[] | string;
  trailer_url?: string;
  chieurap?: boolean | string | number;
  chieu_rap?: boolean;
  view?: number;
  showtimes?: string;
  notify?: string;
  modified?: { time?: string } | string;
  created?: { time?: string } | string;
  tmdb?: {
    id?: string | number;
    type?: string;
    vote_average?: number;
    vote_count?: number;
  };
  imdb?: {
    id?: string | number;
    vote_average?: number;
    vote_count?: number;
  };
  episodes?: RawEpisodeServer[];
  poster_url?: string;
  thumb_url?: string;
  image?: string;
  poster?: string;
  thumb?: string;
  [key: string]: unknown;
}

function getArrayCategories(category: MovieDetailRecord["category"]): NamedSlugItem[] {
  return Array.isArray(category) ? category : [];
}

function getArrayCountries(country: MovieDetailRecord["country"]): NamedSlugItem[] {
  return Array.isArray(country) ? country : [];
}

export function formatVoteCount(v?: number): string {
  if (!v || v <= 0) return "";
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}K`;
  return String(v);
}

export function formatCleanDuration(rawTime?: string | number): string {
  if (!rawTime) return "";
  const raw = String(rawTime).trim();
  if (raw.toLowerCase().includes("phút") || raw.toLowerCase().includes("min")) {
    return raw;
  }
  return `${raw} phút`;
}

export function parseEpisodeNumbers(
  movie: MovieDetailRecord,
  serverCount: number
): { current: number; total: number } {
  const currentStr = String(movie.episode_current || "").trim();
  const totalStr = String(movie.episode_total || "").trim();

  let current = 0;
  let total = typeof movie.episode_total === "number" ? movie.episode_total : 0;

  // 1. Kiểm tra dạng "Tập 13/13" hoặc "13/13" hoặc "Hoàn tất (16/16)"
  const slashMatch = currentStr.match(/(\d+)\s*[\/|\\]\s*(\d+)/);
  if (slashMatch) {
    current = parseInt(slashMatch[1], 10);
    if (!total) {
      total = parseInt(slashMatch[2], 10);
    }
  } else {
    // 2. Tìm số đơn lẻ trong episode_current (vd: "Tập 12" -> 12, "12" -> 12)
    const numMatch = currentStr.match(/(\d+)/);
    if (numMatch) {
      current = parseInt(numMatch[1], 10);
    } else {
      current = serverCount;
    }

    if (!total) {
      const totalMatch = totalStr.match(/(\d+)/);
      if (totalMatch) {
        total = parseInt(totalMatch[1], 10);
      }
    }
  }

  if (!total || total < current) {
    total = Math.max(total || 0, serverCount, current);
  }

  if (total > 0 && current > total) {
    current = total;
  }

  return { current, total };
}

export function extractPeopleAndTaxonomies(movie: MovieDetailRecord) {
  // Danh sách diễn viên dạng mảng (hỗ trợ cả movie.actor, movie.casts, movie.actors)
  const rawActors = movie.actor || movie.casts || movie.actors;
  const actorList: string[] = (
    Array.isArray(rawActors)
      ? rawActors.map(String).map((s) => s.trim()).filter(Boolean)
      : typeof rawActors === "string" && rawActors
        ? rawActors.split(",").map((s) => s.trim()).filter(Boolean)
        : []
  ).filter((a) => !a.toLowerCase().includes("cập nhật") && !a.toLowerCase().includes("updating"));

  // Danh sách đạo diễn dạng mảng (hỗ trợ cả movie.director, movie.directors)
  const rawDirectors = movie.director || movie.directors;
  const directorList: string[] = (
    Array.isArray(rawDirectors)
      ? rawDirectors.map(String).map((s) => s.trim()).filter(Boolean)
      : typeof rawDirectors === "string" && rawDirectors
        ? rawDirectors.split(",").map((s) => s.trim()).filter(Boolean)
        : []
  ).filter((d) => !d.toLowerCase().includes("cập nhật") && !d.toLowerCase().includes("updating"));

  // Danh sách thể loại (hỗ trợ mảng, group object NguonC, string genre)
  const categoryList: NamedSlugItem[] = (() => {
    if (Array.isArray(movie.category)) {
      return movie.category.map((c) => ({
        name: c.name,
        slug: getCanonicalGenreSlug(c.name, c.slug),
      }));
    }
    if (movie.category && typeof movie.category === "object") {
      const extracted: NamedSlugItem[] = [];
      for (const grp of Object.values(movie.category)) {
        const gName = (grp?.group?.name || "").toLowerCase();
        if (gName.includes("thể loại") || gName.includes("the loai")) {
          for (const item of grp.list || []) {
            if (item?.name) {
              extracted.push({
                name: item.name,
                slug: getCanonicalGenreSlug(item.name, item.slug || item.id),
              });
            }
          }
        }
      }
      if (extracted.length > 0) return extracted;
    }
    if (typeof movie.genre === "string" && movie.genre) {
      return movie.genre.split(",").map((g) => ({
        name: g.trim(),
        slug: getCanonicalGenreSlug(g.trim()),
      }));
    }
    return [];
  })().filter((c) => c?.name && !c.name.toLowerCase().includes("cập nhật"));

  // Danh sách quốc gia (hỗ trợ mảng, group object NguonC, string country)
  const countryList: NamedSlugItem[] = (() => {
    if (Array.isArray(movie.country)) {
      return movie.country.map((c) => ({
        name: formatCountryName(c?.name || c?.slug) || c?.name || "",
        slug: getCanonicalCountrySlug(c?.name, c?.slug),
      }));
    }
    if (movie.category && typeof movie.category === "object") {
      const extracted: NamedSlugItem[] = [];
      for (const grp of Object.values(movie.category)) {
        const gName = (grp?.group?.name || "").toLowerCase();
        if (gName.includes("quốc gia") || gName.includes("quoc gia")) {
          for (const item of grp.list || []) {
            if (item?.name) {
              extracted.push({
                name: formatCountryName(item.name || item.slug || item.id) || item.name,
                slug: getCanonicalCountrySlug(item.name, item.slug || item.id),
              });
            }
          }
        }
      }
      if (extracted.length > 0) return extracted;
    }
    if (typeof movie.country === "string" && movie.country) {
      return movie.country.split(",").map((c) => ({
        name: formatCountryName(c) || c.trim(),
        slug: getCanonicalCountrySlug(c.trim()),
      }));
    }
    return [];
  })().filter((c) => c?.name && !c.name.toLowerCase().includes("cập nhật"));

  // Tên gọi khác (tên tiếng Trung/Anh/phụ)
  const rawAlt =
    movie.alternative_names ||
    (movie.origin_name && movie.origin_name !== movie.name ? [movie.origin_name] : []) ||
    (movie.original_name && movie.original_name !== movie.name ? [movie.original_name] : []);
  const altNames: string[] = (
    Array.isArray(rawAlt)
      ? rawAlt.map(String).map((s) => s.trim()).filter(Boolean)
      : typeof rawAlt === "string" && rawAlt
        ? rawAlt.split(",").map((s) => s.trim()).filter(Boolean)
        : []
  ).filter((n) => n.toLowerCase() !== (movie.name || "").toLowerCase());

  const sanitizedAltNames = sanitizeMovieAltNames(altNames, movie);

  return { actorList, directorList, categoryList, countryList, altNames: sanitizedAltNames };
}

export async function resolveTmdbFallbackMedia(
  movie: MovieDetailRecord,
  options?: { skipTmdbSanityCheck?: boolean }
) {
  let tmdbId = movie.tmdb?.id ? String(movie.tmdb.id).trim() : undefined;
  let tmdbType =
    movie.tmdb?.type || (movie.type === "series" || movie.type === "phim-bo" ? "tv" : "movie");

  if ((!tmdbId || isCorruptedTmdbId(tmdbId, movie)) && movie.imdb?.id) {
    const resolvedFromImdb = await resolveTmdbIdFromImdbId(movie.imdb.id, tmdbType);
    if (resolvedFromImdb && isTmdbPayloadMatchingMovie(resolvedFromImdb.meta, movie)) {
      tmdbId = resolvedFromImdb.id;
      tmdbType = resolvedFromImdb.type;
      movie.tmdb = { ...(movie.tmdb || {}), id: resolvedFromImdb.id, type: resolvedFromImdb.type };
    } else if (!tmdbId) {
      tmdbId = undefined;
    }
  }

  if (tmdbId && !options?.skipTmdbSanityCheck) {
    if (isCorruptedTmdbId(tmdbId, movie)) {
      delete movie.tmdb;
      tmdbId = undefined;
    } else {
      const meta = await getTmdbBasicMetadata(tmdbId, tmdbType);
      if (meta && !isTmdbPayloadMatchingMovie(meta, movie)) {
        console.warn(
          `[TMDB Sanity Guard] Discarding mismatched tmdb.id ${tmdbId} from "${movie.name}" (${movie.year})`
        );
        delete movie.tmdb;
        tmdbId = undefined;
      }
    }
  }

  let effectivePosterUrl = pickBestMoviePoster(movie, "/default-poster.jpg");
  let effectiveThumbUrl = pickBestMovieThumb(movie, "/default-hero.jpg");
  let effectiveTrailerUrl = (movie.trailer_url || "").trim();

  const hasGoodPoster = effectivePosterUrl && !effectivePosterUrl.includes("default-poster");
  const hasGoodThumb = effectiveThumbUrl && !effectiveThumbUrl.includes("default-hero");
  const needsTrailer = !effectiveTrailerUrl;
  const isSlowSource = Boolean(
    (effectivePosterUrl && isSlowProviderSourceUrl(effectivePosterUrl)) ||
    (effectiveThumbUrl && isSlowProviderSourceUrl(effectiveThumbUrl))
  );
  const needsPoster = !hasGoodPoster || !hasGoodThumb || isSlowSource;

  if ((needsTrailer || needsPoster) && (tmdbId || movie.origin_name || movie.name)) {
    const isVietnameseCountry =
      (Array.isArray(movie.country) && movie.country.some((c) => (c.name || c.slug || "").toLowerCase().includes("viet"))) ||
      (typeof movie.country === "string" && movie.country.toLowerCase().includes("viet")) ||
      (Array.isArray((movie as unknown as { countries?: unknown[] }).countries) &&
        (movie as unknown as { countries: unknown[] }).countries.some((c) => String(c).toLowerCase().includes("viet")));

    const movieTitleForSearch = isVietnameseCountry
      ? (movie.name || movie.origin_name || "")
      : (movie.origin_name || movie.name || "");
    const tmdbTasks = Promise.allSettled([
      needsTrailer
        ? (async () => {
          let tr = "";
          if (tmdbId) {
            tr = (await getTmdbTrailerUrl(tmdbId, tmdbType).catch(() => "")) || "";
          }
          if (!tr && movieTitleForSearch) {
            tr =
              (await searchTmdbTrailerByTitle(movieTitleForSearch, movie.year, tmdbType).catch(
                () => ""
              )) || "";
          }
          return tr;
        })()
        : Promise.resolve(effectiveTrailerUrl),

      needsPoster
        ? (async () => {
          let pUrl = "";
          let tUrl = "";
          if (tmdbId) {
            const idImages = await getTmdbMediaImagesById(tmdbId, tmdbType).catch(() => null);
            if (idImages?.posterUrl) pUrl = idImages.posterUrl;
            if (idImages?.backdropUrl) tUrl = idImages.backdropUrl;
          }
          if ((!pUrl || !tUrl) && movieTitleForSearch) {
            const res = await searchTmdbPosterByTitle(
              movieTitleForSearch,
              movie.year,
              tmdbType,
              undefined,
              isVietnameseCountry ? "VN" : undefined
            ).catch(() => null);
            if (res?.posterUrl && !pUrl) {
              pUrl = res.posterUrl;
            }
            if (res?.backdropUrl && !tUrl) {
              tUrl = res.backdropUrl;
            }
          }
          return { posterUrl: pUrl, thumbUrl: tUrl };
        })()
        : Promise.resolve({ posterUrl: effectivePosterUrl, thumbUrl: effectiveThumbUrl }),
    ]);

    try {
      const tmdbTimeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("TMDB SSR Timeout")), 1500)
      );
      const [trailerRes, posterRes] = await Promise.race([tmdbTasks, tmdbTimeout]);

      if (trailerRes.status === "fulfilled" && trailerRes.value) {
        effectiveTrailerUrl = trailerRes.value;
      }
      if (posterRes.status === "fulfilled" && posterRes.value) {
        if (posterRes.value.posterUrl) {
          effectivePosterUrl = posterRes.value.posterUrl;
        }
        if (posterRes.value.thumbUrl) {
          effectiveThumbUrl = posterRes.value.thumbUrl;
        }
      }
    } catch {
      // Timeout hoặc lỗi mạng: giữ nguyên ảnh dự phòng ban đầu, không tạo layout shift
    }
  }

  return {
    effectivePosterUrl,
    effectiveThumbUrl,
    effectiveTrailerUrl,
    tmdbId,
    tmdbType,
  };
}

/**
 * Request-scoped memoized movie detail fetcher (React cache)
 * Triệt tiêu hoàn toàn Double Fetch giữa buildMovieMetadata và buildMovieDetailPageData trong cùng 1 request
 */
export const getCachedMovieDetailStatus = cache(
  async (slug: string, source?: "nguonc" | "ophim", ep?: string) => {
    return movieApi.getMovieDetailStatus(slug, source, ep);
  }
);

export const getCachedMovieDetail = cache(
  async (slug: string, source?: "nguonc" | "ophim", ep?: string) => {
    const res = await getCachedMovieDetailStatus(slug, source, ep);
    return res.data;
  }
);

export async function buildMovieMetadata(slug: string) {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://nanaflix.asia").replace(
    /\/+$/,
    ""
  );
  try {
    const cleanSlug = (slug || "").trim().toLowerCase();
    const l1 = cleanSlug ? MOVIE_PAGE_DATA_L1.get(`movie:detail:page:v4:${cleanSlug}::`) : undefined;
    const movieFromL1 = l1 && l1.expireAt > Date.now() ? l1.data.movie : undefined;
    const movie = movieFromL1 ?? ((await getCachedMovieDetailStatus(slug)).data?.movie as MovieDetailRecord | undefined);

    if (!movie) {
      return {
        title: "Không tìm thấy phim",
        description:
          "Bộ phim bạn đang tìm kiếm không tồn tại hoặc đã được chuyển sang liên kết mới.",
        alternates: {
          canonical: `${siteUrl}/movies/${slug}`,
        },
      };
    }
    const rawTitle = movie.name || movie.title || "Phim";
    const originName = movie.origin_name ? ` (${movie.origin_name})` : "";
    const year = movie.year ? ` - ${movie.year}` : "";
    const description =
      cleanHtmlText(movie.content || movie.description) ||
      `Xem phim ${rawTitle}${originName} chất lượng cao Full HD, Vietsub, Thuyết minh miễn phí tốc độ cao trên Nanaflix.`;
    const image = pickBestMovieImage(movie, "/default-poster.jpg");

    return {
      title: `${rawTitle}${originName}${year}`,
      description: description.slice(0, 160),
      alternates: {
        canonical: `${siteUrl}/movies/${slug}`,
      },
      openGraph: {
        title: `${rawTitle}${originName} | Nanaflix`,
        description: description.slice(0, 160),
        images: image ? [{ url: image, alt: rawTitle }] : [],
        type: "video.movie",
      },
      twitter: {
        card: "summary_large_image",
        title: `${rawTitle}${originName} | Nanaflix`,
        description: description.slice(0, 160),
        images: image ? [image] : [],
      },
    };
  } catch {
    return {
      title: "Xem Phim Online Miễn Phí",
      alternates: {
        canonical: `${siteUrl}/movies`,
      },
    };
  }
}

async function buildMovieDetailPageDataInternal(
  slug: string,
  options: { ep?: string; server?: string }
) {
  const { ep, server } = options;
  const { data, transientError } = await getCachedMovieDetailStatus(slug, undefined, ep);
  if (transientError && !data?.movie) {
    throw new TransientMovieDetailError(slug);
  }
  if (!data || !data.movie) {
    return null;
  }

  const movie = data.movie as MovieDetailRecord;
  if (movie.tmdb?.id) {
    if (isCorruptedTmdbId(movie.tmdb.id, movie)) {
      delete movie.tmdb;
      delete movie.imdb;
    } else {
      const meta = await getTmdbBasicMetadata(movie.tmdb.id, movie.tmdb.type || movie.type);
      if (meta && !isTmdbPayloadMatchingMovie(meta, movie)) {
        delete movie.tmdb;
        delete movie.imdb;
      }
    }
  }
  const episodes = data.episodes as RawEpisodeServer[] | undefined;
  const title = movie.name || movie.title || "Phim";

  const arrayCategories = getArrayCategories(movie.category);
  const arrayCountries = getArrayCountries(movie.country);

  const { actorList, directorList, categoryList, countryList, altNames } =
    extractPeopleAndTaxonomies(movie);

  const rawContent = cleanHtmlText(movie.content || movie.description);
  let resolvedTmdbOverview = "";
  if (!rawContent && movie.tmdb?.id) {
    try {
      const fetchedOverview = await Promise.race([
        getTmdbOverviewInVietnamese(movie.tmdb.id, movie.tmdb.type || movie.type),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      if (fetchedOverview) {
        resolvedTmdbOverview = cleanHtmlText(fetchedOverview);
      }
    } catch {
      // Safe fallback to metadata description
    }
  }

  const description =
    rawContent ||
    resolvedTmdbOverview ||
    buildMovieDescriptionFallback({
      origin_name: movie.origin_name,
      year: movie.year,
      time: movie.time,
      lang: movie.lang,
      quality: movie.quality,
      category: categoryList,
      country: countryList,
      director: directorList,
    }) ||
    "";

  const tmdbScore = movie.tmdb?.vote_average ? Number(movie.tmdb.vote_average) : undefined;
  const tmdbVotes = movie.tmdb?.vote_count ? Number(movie.tmdb.vote_count) : undefined;
  const imdbScore = movie.imdb?.vote_average ? Number(movie.imdb.vote_average) : undefined;
  const imdbVotes = movie.imdb?.vote_count ? Number(movie.imdb.vote_count) : undefined;

  let candidateTmdbId = movie.tmdb?.id ? String(movie.tmdb.id).trim() : undefined;
  let candidateTmdbType =
    movie.tmdb?.type || (movie.type === "series" || movie.type === "phim-bo" ? "tv" : "movie");

  if ((!candidateTmdbId || isCorruptedTmdbId(candidateTmdbId, movie)) && movie.imdb?.id) {
    const resolvedFromImdb = await resolveTmdbIdFromImdbId(movie.imdb.id, candidateTmdbType).catch(() => null);
    if (resolvedFromImdb && isTmdbPayloadMatchingMovie(resolvedFromImdb.meta, movie)) {
      candidateTmdbId = resolvedFromImdb.id;
      candidateTmdbType = resolvedFromImdb.type;
      movie.tmdb = { ...(movie.tmdb || {}), id: resolvedFromImdb.id, type: resolvedFromImdb.type };
    } else {
      candidateTmdbId = undefined;
    }
  }

  const [fallbackMedia, cast] = await Promise.all([
    resolveTmdbFallbackMedia(movie, { skipTmdbSanityCheck: true }),
    candidateTmdbId
      ? Promise.race<TmdbCastMember[]>([
          getTmdbMovieCredits(candidateTmdbId, candidateTmdbType, movie).catch(() => []),
          new Promise<TmdbCastMember[]>((resolve) => setTimeout(() => resolve([]), 1000)),
        ])
      : Promise.resolve<TmdbCastMember[]>([]),
  ]);

  const {
    effectivePosterUrl,
    effectiveThumbUrl,
    effectiveTrailerUrl,
    tmdbId,
    tmdbType,
  } = fallbackMedia;

  const tmdbVotesText = formatVoteCount(tmdbVotes);
  const imdbVotesText = formatVoteCount(imdbVotes);

  const isChieuRap = Boolean(
    movie.chieurap === true ||
    movie.chieurap === "true" ||
    movie.chieurap === 1 ||
    movie.chieu_rap === true
  );

  const viewCount = typeof movie.view === "number" && movie.view > 0 ? movie.view : undefined;

  const rawModified =
    (typeof movie.modified === "object" ? movie.modified?.time : movie.modified) ||
    (typeof movie.created === "object" ? movie.created?.time : movie.created) ||
    movie.time;
  const modifiedTime = rawModified ? new Date(rawModified) : null;
  const formattedModified =
    modifiedTime && !isNaN(modifiedTime.getTime())
      ? modifiedTime.toLocaleDateString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
      : null;

  const rawEpisodes = episodes && episodes.length > 0 ? episodes : movie.episodes || [];
  // Loại bỏ mảng episodes thô khỏi object movie để chống nhân bản dữ liệu tập phim vào RSC payload & HTML
  // (episodeServers bên dưới đã chứa đầy đủ dữ liệu tập phim đã chuẩn hóa, mã hóa stream cho WatchController)
  const { episodes: _unusedRawEpisodes, ...leanMovie } = movie;

  const dualServers = filterDualServers(rawEpisodes) as RawEpisodeServer[];
  const episodeServers: NormalizedEpisodeServer[] = dualServers.map((srv, sIdx) => ({
    server_name: srv.server_name || `Server #${sIdx + 1}`,
    server_data: deduplicateServerEpisodes(
      (srv.server_data || []).map((item) => ({
        name: item.name || "",
        slug: item.slug || "",
        link_embed: encodeStreamUrl(item.link_embed || ""),
        link_m3u8: encodeStreamUrl(item.link_m3u8 || ""),
      }))
    ) as NormalizedEpisodeItem[],
  }));

  // Ưu tiên đưa các server có nguồn tương thích Trình phát Nanaflix (.m3u8) lên hàng đầu
  episodeServers.sort((a, b) => {
    const aCan = canServerUseNanaflixPlayer(a) ? 1 : 0;
    const bCan = canServerUseNanaflixPlayer(b) ? 1 : 0;
    return bCan - aCan;
  });

  const serverSummaries = episodeServers.map((s) => ({
    server_name: s.server_name,
    count: s.server_data.length,
  }));

  // Nếu người dùng không chỉ định server cụ thể trên URL (?server=), ưu tiên chọn server dùng được trình phát Nanaflix
  let currentServerIndex = 0;
  if (server !== undefined && server !== null && server !== "") {
    currentServerIndex = Math.min(
      Math.max(0, parseInt(server, 10)),
      Math.max(0, episodeServers.length - 1)
    );
  } else {
    const playableIdx = episodeServers.findIndex((s) => canServerUseNanaflixPlayer(s));
    if (playableIdx !== -1) {
      currentServerIndex = playableIdx;
    }
  }
  const currentServer = episodeServers[currentServerIndex] || episodeServers[0];
  const serverData: NormalizedEpisodeItem[] = currentServer?.server_data || [];
  const isTrailerOnly =
    movie.status === "trailer" ||
    serverData.length === 0 ||
    movie.episode_current === "Trailer";
  const isSingleEpisode = serverData.length <= 1;

  const cleanDuration = formatCleanDuration(movie.time);
  const { current: currentEpNum, total: totalEpNum } = parseEpisodeNumbers(
    movie,
    serverData.length
  );
  const isCompleted =
    movie.status === "completed" || (totalEpNum > 0 && currentEpNum >= totalEpNum);
  const hasProgress = totalEpNum > 1 && currentEpNum > 0;
  const progressPercent = hasProgress
    ? Math.min(100, Math.round((currentEpNum / totalEpNum) * 100))
    : 0;

  const activeEpisode = ep ? findEpisodeMatch(serverData, ep) : serverData[0];
  const videoLink = activeEpisode?.link_embed || activeEpisode?.link_m3u8;
  const embedSrc = activeEpisode?.link_embed;
  const rawM3u8 =
    activeEpisode?.link_m3u8 || activeEpisode?.m3u8 || activeEpisode?.file;

  const primaryGenreSlug =
    getCanonicalGenreSlug(categoryList[0]?.name, categoryList[0]?.slug) ||
    getCanonicalGenreSlug(arrayCategories[0]?.name, arrayCategories[0]?.slug);
  const primaryGenreName =
    categoryList[0]?.name || arrayCategories[0]?.name || "Thể loại";

  const bestImagePoster = pickBestMovieImage(movie, "/default-poster.jpg");
  const bestImageHero = pickBestMovieImage(movie, "/default-hero.jpg");

  const isSeries =
    movie.type === "series" ||
    movie.type === "tvshows" ||
    serverData.length > 1 ||
    (Boolean(movie.episode_total) && parseInt(String(movie.episode_total), 10) > 1);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": isSeries ? "TVSeries" : "Movie",
    name: title,
    alternateName: movie.origin_name || undefined,
    image: pickBestMovieImage(movie, "https://nanaflix.asia/default-poster.jpg"),
    description:
      cleanHtmlText(movie.content || movie.description) ||
      `Xem phim ${title} chất lượng cao Full HD, Vietsub trên Nanaflix.`,
    datePublished: movie.year ? `${movie.year}` : undefined,
    genre: arrayCategories.map((c) => c.name),
    actor: actorList.slice(0, 10).map((actorName) => ({
      "@type": "Person",
      name: actorName,
    })),
    director: directorList.slice(0, 5).map((directorName) => ({
      "@type": "Person",
      name: directorName,
    })),
    ...(movie.tmdb?.vote_average
      ? {
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: movie.tmdb.vote_average,
          bestRating: "10",
          ratingCount: movie.tmdb.vote_count || 50,
        },
      }
      : {}),
  };

  return {
    movie: leanMovie as MovieDetailRecord,
    title,
    description,
    actorList,
    directorList,
    categoryList,
    countryList,
    altNames,
    arrayCategories,
    arrayCountries,
    tmdbScore,
    tmdbVotesText,
    imdbScore,
    imdbVotesText,
    effectivePosterUrl,
    effectiveThumbUrl,
    effectiveTrailerUrl,
    bestImagePoster,
    bestImageHero,
    tmdbId,
    tmdbType,
    isChieuRap,
    viewCount,
    formattedModified,
    episodeServers,
    serverSummaries,
    currentServerIndex,
    serverData,
    isTrailerOnly,
    isSingleEpisode,
    cleanDuration,
    currentEpNum,
    totalEpNum,
    isCompleted,
    hasProgress,
    progressPercent,
    activeEpisode,
    videoLink,
    embedSrc,
    rawM3u8,
    primaryGenreSlug,
    primaryGenreName,
    isSeries,
    jsonLd,
    cast,
  };
}

// L1 RAM + L2 Redis DB 1 Cache for fully-resolved MovieDetailPageData
// Drops Vercel Active CPU from ~487ms to ~15ms per movie page render.
const MOVIE_PAGE_DATA_L1 = new Map<
  string,
  {
    data: NonNullable<Awaited<ReturnType<typeof buildMovieDetailPageDataInternal>>>;
    expireAt: number;
  }
>();
const MAX_MOVIE_PAGE_DATA_L1 = 1500;
const MOVIE_PAGE_DATA_TTL_MS = 60 * 60 * 1000; // 1h in-memory RAM
const MOVIE_PAGE_DATA_REDIS_TTL_SEC = 24 * 60 * 60; // 24h in Redis DB 1
const MOVIE_PAGE_DATA_IN_FLIGHT = new Map<
  string,
  Promise<Awaited<ReturnType<typeof buildMovieDetailPageDataInternal>>>
>();

async function getCachedMovieDetailPageData(
  slug: string,
  options: { ep?: string; server?: string }
) {
  const cleanSlug = (slug || "").trim().toLowerCase();
  if (!cleanSlug) return null;
  const epKey = options.ep ? String(options.ep).trim() : "";
  const serverKey = options.server ? String(options.server).trim() : "";
  const cacheKey = `movie:detail:page:v4:${cleanSlug}:${epKey}:${serverKey}`;

  // 1. L1 RAM Cache (0ms)
  const now = Date.now();
  const l1 = MOVIE_PAGE_DATA_L1.get(cacheKey);
  if (l1 && l1.expireAt > now) {
    return l1.data;
  }

  const existingFlight = MOVIE_PAGE_DATA_IN_FLIGHT.get(cacheKey);
  if (existingFlight) {
    return existingFlight;
  }

  const task = (async () => {
    // 2. L2 Redis DB 1 Cache (~2-5ms)
    try {
      const cached = await cacheService.get<
        NonNullable<Awaited<ReturnType<typeof buildMovieDetailPageDataInternal>>>
      >(cacheKey);
      if (cached && cached.movie) {
        setBoundedMap(MOVIE_PAGE_DATA_L1, cacheKey, { data: cached, expireAt: Date.now() + MOVIE_PAGE_DATA_TTL_MS }, MAX_MOVIE_PAGE_DATA_L1);
        return cached;
      }
    } catch {
      // Graceful fallback to compute on error
    }

    // 3. Fallback: Compute expensive data (TMDB lookup + AES Crypto stream encryption)
    const freshData = await buildMovieDetailPageDataInternal(slug, options);
    if (freshData && freshData.movie) {
      setBoundedMap(MOVIE_PAGE_DATA_L1, cacheKey, { data: freshData, expireAt: Date.now() + MOVIE_PAGE_DATA_TTL_MS }, MAX_MOVIE_PAGE_DATA_L1);
      cacheService.set(cacheKey, freshData, MOVIE_PAGE_DATA_REDIS_TTL_SEC).catch(() => {});
    }
    return freshData;
  })().finally(() => {
    MOVIE_PAGE_DATA_IN_FLIGHT.delete(cacheKey);
  });

  MOVIE_PAGE_DATA_IN_FLIGHT.set(cacheKey, task);
  return task;
}

export const buildMovieDetailPageData = cache(getCachedMovieDetailPageData);
