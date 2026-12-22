import {
  pickHeroBackdropImage,
  pickBestMoviePoster,
  toHighResBackdropUrl,
  isClientSafeCdnImageUrl,
  formatCountryName,
} from "@/lib/movieMedia";
import { cleanHtmlText } from "@/lib/cleanHtml";
import { clientSynopsisCache } from "@/services/synopsisService";

export const AUTO_SLIDE_NORMAL_MS = 8500;
export const AUTO_SLIDE_TRAILER_MS = 26000;

export type HeroMovie = {
  slug?: string;
  name?: string;
  title?: string;
  content?: string;
  description?: string;
  thumb_url?: string;
  poster_url?: string;
  poster_path?: string;
  imageUrl?: string;
  backdrop_url?: string;
  backdropUrl?: string;
  banner_url?: string;
  bannerUrl?: string;
  backdrop_path?: string;
  backdropPath?: string;
  year?: string | number;
  status?: string;
  episode_current?: string;
  lang?: string;
  quality?: string;
  time?: string | number;
  origin_name?: string;
  category?: Array<{ name?: string } | string>;
  country?: Array<{ name?: string; slug?: string }>;
  director?: string[];
  trailer_url?: string;
  tmdb?: {
    id?: string | number;
    type?: string;
    poster_path?: string;
    vote_average?: string | number;
    vote_count?: number;
  };
  [key: string]: unknown;
};

export interface HeroMovieMeta {
  title: string;
  isTrailerOnly: boolean;
  genresList: string[];
  rawEpisode: string;
  isEpisodeUseful: boolean;
  cleanDuration: string | null;
  displaySynopsis: string;
  heroCountry: string;
  voteText: string | null;
  heroImageSrc: string;
  mobileHeroImageSrc: string;
}

const USELESS_EPISODE_TAGS = new Set([
  "full",
  "trailer",
  "hd",
  "fhd",
  "4k",
  "cam",
  "sd",
  "đang cập nhật",
  "updating",
  "hoàn tất",
  "hoan tat",
  "completed",
  "end",
]);

function formatHeroEpisodeLabel(rawEpisode: string): string | null {
  const trimmed = rawEpisode.trim();
  if (!trimmed || USELESS_EPISODE_TAGS.has(trimmed.toLowerCase())) {
    return null;
  }

  // "Hoàn Tất (16/16)" -> "16 tập"; bỏ qua "Hoàn Tất (1/1)" vì đây là phim lẻ
  const completedRatioMatch = trimmed.match(
    /ho[àa]n\s*t[ấa]t\s*\(\s*(\d+)\s*\/\s*(\d+)\s*\)/i,
  );
  if (completedRatioMatch) {
    const totalEpisodes = Number(completedRatioMatch[2]);
    return totalEpisodes > 1 ? `${totalEpisodes} tập` : null;
  }

  const completedCountMatch = trimmed.match(
    /ho[àa]n\s*t[ấa]t\s*(\d+)(?:\s*t[ậa]p)?/i,
  );
  if (completedCountMatch) {
    const totalEpisodes = Number(completedCountMatch[1]);
    return totalEpisodes > 1 ? `${totalEpisodes} tập` : null;
  }

  if (/^ho[àa]n\s*t[ấa]t\b/i.test(trimmed) || /^1\s*t[ậa]p$/i.test(trimmed)) {
    return null;
  }

  return trimmed;
}

/**
 * Normalizes hero slide metadata (title, duration, episode status, genres,
 * clean synopsis, TMDB score, and high-res backdrop URL).
 */
export function computeHeroMovieMeta(
  featuredMovie: HeroMovie | undefined,
  currentSlug: string | undefined,
  synopsisMap: Record<string, string>,
  failedHeroImages: Record<string, boolean>,
): HeroMovieMeta {
  const title = featuredMovie?.name || featuredMovie?.title || "Featured";
  const isTrailerOnly =
    featuredMovie?.status === "trailer" ||
    featuredMovie?.episode_current === "Trailer";
  const descriptionRaw =
    featuredMovie?.content || featuredMovie?.description || "";
  const descriptionClean = cleanHtmlText(descriptionRaw);

  const genresList = Array.isArray(featuredMovie?.category)
    ? featuredMovie.category
        .map((c) => (typeof c === "string" ? c : c?.name))
        .filter((name): name is string =>
          Boolean(name && !name.toLowerCase().includes("cập nhật")),
        )
    : [];

  const formattedEpisode = formatHeroEpisodeLabel(
    featuredMovie?.episode_current || "",
  );
  const rawEpisode = formattedEpisode || "";
  const isEpisodeUseful = Boolean(formattedEpisode);

  const cleanDuration = (() => {
    if (!featuredMovie?.time) return null;
    const raw = String(featuredMovie.time)
      .trim()
      .replace(/phút\/tập\s*phút/gi, "phút/tập")
      .replace(/phút\s*phút/gi, "phút");
    if (!raw || raw.toLowerCase().includes("đang cập nhật")) return null;
    if (raw.toLowerCase().includes("phút") || raw.toLowerCase().includes("h")) {
      return raw;
    }
    return `${raw} phút`;
  })();

  const activeHeroSynopsisRaw = currentSlug
    ? synopsisMap[currentSlug] || clientSynopsisCache.get(currentSlug) || ""
    : "";
  const activeHeroSynopsis = cleanHtmlText(activeHeroSynopsisRaw);

  const hasRealSynopsis = Boolean(
    (activeHeroSynopsis &&
      !activeHeroSynopsis.startsWith("Tên gốc:") &&
      activeHeroSynopsis.trim().length > 10) ||
      (descriptionClean &&
        !descriptionClean.startsWith("Tên gốc:") &&
        descriptionClean.trim().length > 10),
  );
  const displaySynopsis = hasRealSynopsis
    ? activeHeroSynopsis || descriptionClean
    : "";

  const firstCountry = Array.isArray(featuredMovie?.country)
    ? featuredMovie.country[0]
    : undefined;
  const heroCountry = formatCountryName(
    firstCountry?.name ||
      firstCountry?.slug ||
      (featuredMovie?.country as unknown),
  );

  const voteAverage = featuredMovie?.tmdb?.vote_average;
  const voteText =
    voteAverage !== undefined && voteAverage !== null && voteAverage !== ""
      ? Number(voteAverage).toFixed(1)
      : null;

  // Giữ targetWidth w1280 ổn định giữa SSR và client hydration
  const targetWidth = "w1280";
  const resolvedHeroSrc =
    !featuredMovie || (currentSlug && failedHeroImages[currentSlug])
      ? ""
      : toHighResBackdropUrl(
          pickHeroBackdropImage(
            featuredMovie,
            "/default-hero.jpg",
            targetWidth,
          ),
          targetWidth,
        );
  const heroImageSrc = resolvedHeroSrc || "/default-hero.jpg";

  // Mobile (<640px) có khung Hero tỉ lệ dọc (~2:3): ưu tiên poster dọc TMDb w500/CDN nhẹ (~40-65KB)
  // thay vì crop từ backdrop ngang w1280; chỉ dùng khi URL thuộc CDN an toàn, ngược lại fallback về heroImageSrc.
  const rawMobilePoster =
    !featuredMovie || (currentSlug && failedHeroImages[currentSlug])
      ? ""
      : pickBestMoviePoster(featuredMovie, "");
  const normalizedMobilePoster = rawMobilePoster.includes("image.tmdb.org/t/p/")
    ? rawMobilePoster.replace(
        /\/t\/p\/(w185|w300|w342|w780|w1280|w1920|original)\//,
        "/t/p/w500/",
      )
    : rawMobilePoster;
  const isDistinctVerticalCdnPoster =
    Boolean(normalizedMobilePoster) &&
    isClientSafeCdnImageUrl(normalizedMobilePoster) &&
    !normalizedMobilePoster.toLowerCase().includes("backdrop") &&
    !normalizedMobilePoster.toLowerCase().includes("banner") &&
    !normalizedMobilePoster.toLowerCase().includes("-thumb.");
  const mobileHeroImageSrc = isDistinctVerticalCdnPoster
    ? normalizedMobilePoster
    : heroImageSrc;

  return {
    title,
    isTrailerOnly,
    genresList,
    rawEpisode,
    isEpisodeUseful,
    cleanDuration,
    displaySynopsis,
    heroCountry,
    voteText,
    heroImageSrc,
    mobileHeroImageSrc,
  };
}
