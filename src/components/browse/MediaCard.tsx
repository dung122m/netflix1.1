"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Check,
  Film,
  Bookmark,
  X,
} from "lucide-react";
import { isInWatchlist, toggleWatchlist, subscribeToWatchlist } from "@/lib/watchlist";
import { formatEpisodeName, isFullEpisodeLabel } from "@/lib/formatEpisode";
import {
  pickBestMoviePoster,
  pickBestMovieThumb,
  toOptimizedCardPosterUrl,
  formatCountryName,
  COUNTRY_DISPLAY_MAP,
} from "@/lib/movieMedia";
import { MoviePosterImage } from "@/components/ui/MoviePosterImage";
import { extractYoutubeId } from "@/lib/trailerHelper";
import { clientSynopsisCache, fetchMovieSynopsisShared } from "@/services/synopsisService";

const TrailerModal = dynamic(
  () => import("@/components/modals/TrailerModal").then((m) => m.TrailerModal),
  { ssr: false }
);

export { clientSynopsisCache, fetchMovieSynopsisShared, COUNTRY_DISPLAY_MAP, formatCountryName, extractYoutubeId };
export const clientTrailerCache = new Map<string, string>();

export interface MediaCardProps {
  slug: string;
  title: string;
  origin_name?: string;
  imageUrl?: string;
  posterUrl?: string;
  thumbUrl?: string;
  genre?: string;
  description?: string;
  priority?: boolean;
  time?: string;
  year?: string | number;
  rating?: string | number;
  quality?: string;
  lang?: string;
  rank?: number;
  chieurap?: boolean;
  sub_docquyen?: boolean;
  actor?: string[];
  director?: string[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  country?: string | any;
  type_name?: string;
  hasTrailer?: boolean;
  trailer_url?: string;
  isTrailerOnly?: boolean;
  matchSnippet?: string;
  tmdbId?: string | number;
  matchType?: "title" | "actor" | "content";
  itemType?: "movie" | "series" | "episode";
  seriesSlug?: string;
  seriesTitle?: string;
  episodeSlug?: string;
  episodeName?: string;
  seasonName?: string;
  isActive?: boolean;
  selected?: boolean;
  progressPercent?: number;
  onRemove?: (e: React.MouseEvent) => void;
  removeTooltip?: string;
  updatedTimeAgo?: string;
  /** Nhãn phụ sau năm phát hành (ví dụ thể loại ở BXH: "2026 • Phiêu Lưu") */
  secondaryTag?: string;
  /** Nhãn trạng thái tuỳ biến ở dòng phụ (ví dụ Tiếp tục xem: "Đã xem 4%" hoặc "Tập 77") */
  statusText?: string;
  /** Nhãn metadata bên phải ở dòng phụ (ví dụ Tiếp tục xem: "Còn 2g 46p") */
  rightMetaText?: string;
  /** Bật/tắt nút Yêu thích & Trailer khi hover (mặc định bật ở trang duyệt phim, tắt ở BXH/Tiếp tục xem) */
  showQuickActions?: boolean;
  /** Ẩn huy hiệu tập nổi trên poster (dùng khi dòng phụ đã hiển thị tên tập) */
  hideEpisodeBadge?: boolean;
  /** Tắt hiệu ứng nhấc thẻ nội bộ khi thẻ cha bên ngoài tự xử lý (ví dụ NumberedRankCard) */
  disableHoverLift?: boolean;
  /** Callback khi MoviePosterImage phân giải được URL TMDb tối ưu */
  onPosterResolved?: (resolvedUrl: string) => void;
}

const MediaCardInner: React.FC<MediaCardProps> = ({
  slug,
  title,
  origin_name,
  imageUrl = "",
  posterUrl,
  thumbUrl,
  tmdbId,
  genre,
  priority = false,
  time,
  year,
  quality,
  chieurap: _chieurap,
  sub_docquyen: _sub_docquyen,
  country: initialCountry,
  type_name: initialTypeName,
  hasTrailer: initialHasTrailer = false,
  trailer_url: initialTrailerUrl,
  isTrailerOnly = false,
  matchSnippet,
  itemType,
  seriesSlug,
  seriesTitle,
  episodeSlug,
  episodeName,
  seasonName,
  isActive = false,
  selected = false,
  progressPercent,
  onRemove,
  removeTooltip,
  updatedTimeAgo,
  secondaryTag,
  statusText,
  rightMetaText,
  showQuickActions = true,
  hideEpisodeBadge = false,
  disableHoverLift = false,
  onPosterResolved,
}) => {
  const isCardActive = Boolean(isActive || selected);
  const [inList, setInList] = useState(false);
  const [loadedPosterSlug, setLoadedPosterSlug] = useState<string | null>(null);
  const isPosterLoaded = loadedPosterSlug === slug;
  const handleImageLoadedChange = useCallback(
    (loaded: boolean) => {
      setLoadedPosterSlug(loaded ? slug : null);
    },
    [slug]
  );

  // Chọn poster dọc tối ưu nhất từ props (100% deterministic giữa SSR và Client)
  const initialPoster = React.useMemo(() => {
    const best = pickBestMoviePoster(
      {
        poster_url: posterUrl,
        thumb_url: thumbUrl,
        imageUrl,
        name: title,
        origin_name,
        slug,
      },
      ""
    );
    if (best && !best.includes("/api/img-thumb") && !best.includes("/default-")) {
      return toOptimizedCardPosterUrl(best);
    }
    const fallbackThumb = pickBestMovieThumb(
      { poster_url: posterUrl, thumb_url: thumbUrl, imageUrl },
      ""
    );
    if (fallbackThumb && !fallbackThumb.includes("/api/img-thumb") && !fallbackThumb.includes("/default-")) {
      return toOptimizedCardPosterUrl(fallbackThumb);
    }
    return "";
  }, [posterUrl, thumbUrl, imageUrl, title, origin_name, slug]);

  // Trạng thái Trailer & Modal Trailer (Chỉ kích hoạt khi bấm nút xem Trailer)
  const [trailerUrl, setTrailerUrl] = useState<string>(
    () => initialTrailerUrl || clientTrailerCache.get(slug) || ""
  );
  const [hasTrailerState, setHasTrailerState] = useState<boolean>(
    () => initialHasTrailer || Boolean(initialTrailerUrl) || isTrailerOnly || clientTrailerCache.has(slug)
  );
  const [showTrailerModal, setShowTrailerModal] = useState(false);
  const [isLoadingTrailer, setIsLoadingTrailer] = useState(false);

  // Đồng bộ Watchlist qua 1 shared listener duy nhất
  useEffect(() => {
    if (!showQuickActions) return;
    setInList(isInWatchlist(slug));
    const unsubscribe = subscribeToWatchlist(slug, (newInList) => {
      setInList(newInList);
    });
    return () => unsubscribe();
  }, [slug, showQuickActions]);

  // Phím ESC đóng Trailer Modal
  useEffect(() => {
    if (!showTrailerModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowTrailerModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showTrailerModal]);

  // Năm phát hành được lọc an toàn (loại bỏ năm lỗi như 1885)
  const displayYear = (() => {
    if (!year) return "";
    const parsed = typeof year === "number" ? year : parseInt(String(year).trim(), 10);
    const maxYear = new Date().getFullYear() + 2;
    if (Number.isFinite(parsed) && parsed >= 1920 && parsed <= maxYear) {
      return String(parsed);
    }
    return "";
  })();

  const displayTime =
    time && typeof time === "string" && time.trim() && time.trim() !== "Đang cập nhật" && time.trim() !== "N/A"
      ? time.trim()
      : "";

  const isEpisode = itemType === "episode" || Boolean(episodeSlug) || slug.includes("__ep__");
  const sSlug = seriesSlug || (slug.includes("__ep__") ? slug.split("__ep__")[0] : slug);
  const epSlug = episodeSlug || (slug.includes("__ep__") ? slug.split("__ep__")[1] : "");
  const targetHref = React.useMemo(() => {
    if (isEpisode && epSlug) {
      return `/movies/${sSlug}?ep=${encodeURIComponent(epSlug)}`;
    }
    return `/movies/${slug}`;
  }, [isEpisode, epSlug, sSlug, slug]);

  const episodeBadgeText = React.useMemo(() => {
    if (hideEpisodeBadge || !isEpisode) return null;
    if (episodeName) {
      const trimmed = episodeName.trim();
      if (isFullEpisodeLabel(trimmed) || /^tap-full$/i.test(trimmed)) return null;
      return formatEpisodeName(trimmed);
    }
    if (!epSlug || /^(full|tap-full)$/i.test(epSlug.trim())) return null;
    const numMatch = epSlug.match(/(\d+)/);
    return numMatch ? `Tập ${numMatch[1]}` : null;
  }, [hideEpisodeBadge, isEpisode, episodeName, epSlug]);

  const handleToggleList = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const nextState = toggleWatchlist({
      slug,
      title,
      origin_name,
      tmdbId,
      imageUrl: initialPoster || imageUrl,
      poster: posterUrl || initialPoster || imageUrl,
      year: displayYear,
      genre,
      time: displayTime,
      country: initialCountry,
      type_name: initialTypeName,
      itemType,
      seriesSlug,
      seriesTitle,
      episodeSlug,
      episodeName,
      seasonName,
    });
    setInList(nextState);
  };

  const handleCardClick = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("app:loading-start"));
    }
  };

  const handleTrailerClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    let targetUrl = trailerUrl || clientTrailerCache.get(slug) || "";
    if (!targetUrl && slug) {
      setIsLoadingTrailer(true);
      try {
        const data = await fetchMovieSynopsisShared(slug);
        if (data?.trailer_url) {
          clientTrailerCache.set(slug, data.trailer_url);
          setTrailerUrl(data.trailer_url);
          setHasTrailerState(true);
          targetUrl = data.trailer_url;
        }
      } catch {
      } finally {
        setIsLoadingTrailer(false);
      }
    }
    setShowTrailerModal(true);
  };

  const modalTrailerUrl = trailerUrl || clientTrailerCache.get(slug) || null;

  const displayQualityBadge = (() => {
    if (!quality || typeof quality !== "string") return "";
    const clean = quality.trim().toUpperCase();
    if (clean.includes("CAM")) return "CAM";
    if (clean.includes("4K") || clean.includes("UHD")) return "4K";
    return "";
  })();

  const cardType =
    itemType === "series" ||
    itemType === "episode" ||
    Boolean(episodeSlug) ||
    initialTypeName === "Phim bộ" ||
    initialTypeName === "series"
      ? "series"
      : "movie";

  return (
    <div className="group/card relative flex flex-col w-full select-none cursor-pointer">
      <div
        className={`flex flex-col w-full ${
          disableHoverLift
            ? ""
            : "group-hover/card:scale-[1.025] group-hover/card:-translate-y-1 transition-transform duration-200 ease-out motion-reduce:transform-none"
        }`}
      >
        {/* 1. KHỐI POSTER NGHỆ THUẬT (2:3 CHUẨN BXH MƯỢT MÀ, PURE GPU COMPOSITOR) */}
        <div
          className={`relative isolate aspect-[2/3] w-full rounded-xl overflow-hidden bg-zinc-950 bg-gradient-to-br from-zinc-800/70 via-zinc-900 to-zinc-950 ${
            isCardActive ? "shadow-[inset_0_0_0_2px_#22c55e]" : ""
          }`}
          data-card-active={isCardActive ? "true" : undefined}
        >
          <Link
            href={targetHref}
            prefetch={false}
            onClick={handleCardClick}
            tabIndex={0}
            aria-label={`Xem phim ${title}`}
            className="block absolute inset-0 z-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:ring-inset rounded-xl"
          >
            {/* LỚP NỀN POSTER TYPOGRAPHY CANVAS (CHỈ RENDER KHI CHƯA TẢI XONG HOẶC LỖI ẢNH) */}
            {!isPosterLoaded && (
              <div
                className="absolute inset-0 z-0 flex flex-col items-center justify-between p-3.5 bg-gradient-to-b from-zinc-850 via-zinc-900 to-zinc-950 select-none overflow-hidden text-center"
                aria-hidden="true"
              >
                <div className="w-full flex items-center justify-center pt-1">
                  <div className="inline-flex items-center gap-1.5 poster-placeholder-logo opacity-80">
                    <div className="w-4.5 h-3.5 rounded-[3px] bg-[#EA1D24] flex items-center justify-center shadow-sm">
                      <svg
                        viewBox="0 0 24 24"
                        className="w-2 h-2 text-[#FFF200] fill-current"
                        aria-hidden="true"
                      >
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                      </svg>
                    </div>
                    <span className="text-white font-black text-[11px] tracking-tight drop-shadow-sm">Nanaflix</span>
                  </div>
                </div>

                <div className="w-full my-auto px-1 flex flex-col items-center justify-center">
                  <span className="text-white/95 font-bold text-xs sm:text-[13px] leading-snug line-clamp-3 text-center drop-shadow">
                    {title}
                  </span>
                  {origin_name && origin_name !== title && (
                    <span className="text-zinc-500 text-[10px] italic line-clamp-1 mt-1 font-medium">
                      {origin_name}
                    </span>
                  )}
                </div>

                <div className="w-full flex items-center justify-center gap-1.5 text-[10px] text-zinc-400 pb-1 font-sans tabular-nums">
                  {displayYear && <span>{displayYear}</span>}
                  {genre && (
                    <>
                      <span className="text-zinc-600">•</span>
                      <span className="truncate max-w-[80px]">{genre}</span>
                    </>
                  )}
                </div>
              </div>
            )}

            <MoviePosterImage
              src={initialPoster}
              alt={title}
              title={title}
              origin_name={origin_name}
              slug={slug}
              year={year}
              type={cardType}
              tmdbId={tmdbId}
              fill
              sizes="(max-width: 640px) 160px, (max-width: 768px) 200px, 240px"
              priority={priority}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              quality={85}
              fallbackSrc=""
              onPosterResolved={onPosterResolved}
              onImageLoadedChange={handleImageLoadedChange}
              className="relative z-[1] object-cover object-center group-hover/card:scale-105 transition-transform duration-500 ease-out motion-reduce:transform-none"
            />
          </Link>

          {/* HUY HIỆU CHẤT LƯỢNG ĐẶC BIỆT (CAM / 4K) */}
          {displayQualityBadge && (
            <div className="absolute top-2 right-2 z-10 pointer-events-none">
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  displayQualityBadge === "CAM"
                    ? "bg-amber-950/90 text-amber-300"
                    : "bg-black/85 text-zinc-100"
                }`}
              >
                {displayQualityBadge}
              </span>
            </div>
          )}

          {/* HUY HIỆU TẬP PHIM */}
          {episodeBadgeText && (
            <div className="absolute top-2 left-2 z-10 pointer-events-none">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[11px] font-bold bg-amber-500 text-black shadow select-none">
                {episodeBadgeText}
              </span>
            </div>
          )}

          {/* NÚT XOÁ (LỊCH SỬ / TIẾP TỤC XEM / YÊU THÍCH) */}
          {onRemove && (
            <div className="absolute top-2 right-2 z-20 pointer-events-auto">
              <button
                type="button"
                onClick={onRemove}
                title={removeTooltip || "Xóa"}
                aria-label={removeTooltip || `Xóa ${title}`}
                className="w-7 h-7 rounded-full bg-black/85 hover:bg-netflix-red hover:text-white text-zinc-300 flex items-center justify-center shadow-lg transition-transform transition-colors duration-200 hover:scale-110 active:scale-90 cursor-pointer opacity-100 sm:opacity-0 sm:group-hover/card:opacity-100 focus-visible:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* THANH TIẾN ĐỘ PHÁT */}
          {typeof progressPercent === "number" && progressPercent >= 0 && (
            <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/20 z-10 overflow-hidden">
              <div
                className="h-full bg-netflix-red rounded-r-full transition-[width] duration-500"
                style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
              />
            </div>
          )}

          {/* CỤM HÀNH ĐỘNG NHANH (KHI BẬT showQuickActions) */}
          {showQuickActions && (
            <>
              <div className="absolute bottom-2.5 right-2.5 z-20 pointer-events-auto opacity-0 group-hover/card:opacity-100 focus-within:opacity-100 transition-opacity duration-200 hidden sm:flex items-center">
                <button
                  type="button"
                  onClick={handleToggleList}
                  title={inList ? "Bỏ khỏi Yêu thích" : "Lưu vào Yêu thích"}
                  aria-label={inList ? `Bỏ lưu phim ${title} khỏi Yêu thích` : `Lưu phim ${title} vào Yêu thích`}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform transition-colors duration-150 hover:scale-110 active:scale-95 cursor-pointer shadow-md shadow-black/50 outline-none focus-visible:ring-2 focus-visible:ring-netflix-red ${
                    inList
                      ? "bg-netflix-red text-white hover:brightness-110"
                      : "bg-black/85 hover:bg-netflix-red hover:text-white text-white"
                  }`}
                >
                  {inList ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Bookmark className="w-3.5 h-3.5 transition-colors" />}
                </button>
              </div>

              {(trailerUrl || hasTrailerState || isTrailerOnly) && (
                <div className="absolute bottom-2.5 left-2.5 z-20 pointer-events-auto opacity-0 group-hover/card:opacity-100 focus-within:opacity-100 transition-opacity duration-200 hidden sm:flex">
                  <button
                    type="button"
                    onClick={handleTrailerClick}
                    disabled={isLoadingTrailer}
                    title="Xem Trailer chính thức"
                    aria-label={`Xem Trailer phim ${title}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/85 hover:bg-white hover:text-zinc-950 text-white text-[11px] font-bold transition-transform transition-colors duration-150 hover:scale-105 active:scale-95 cursor-pointer shadow-md shadow-black/50 outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <Film className="w-3 h-3 text-current" />
                    <span>{isLoadingTrailer ? "..." : "Trailer"}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* 2. THÔNG TIN PHIM DƯỚI POSTER */}
        <div className="relative z-10 pt-2 sm:pt-2.5 px-0.5 flex flex-col w-full min-w-0">
          {matchSnippet && (
            <div className="flex items-center gap-1 text-[11px] text-amber-300 font-medium line-clamp-1 mb-1">
              <span className="font-bold text-amber-300 shrink-0">Khớp:</span>
              <span className="italic text-amber-200/90 truncate">{matchSnippet}</span>
            </div>
          )}

          <Link
            href={targetHref}
            prefetch={false}
            onClick={handleCardClick}
            aria-label={title}
            className="outline-none block w-full min-w-0"
          >
            <h3
              title={title}
              className="text-zinc-100 group-hover/card:text-netflix-red font-semibold text-xs sm:text-[13px] md:text-[14px] leading-snug truncate w-full transition-colors"
            >
              {title}
            </h3>
          </Link>

          {statusText !== undefined ? (
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs mt-1 select-none leading-none h-4">
              <span className="text-zinc-300 font-medium font-sans tabular-nums truncate">
                {statusText}
              </span>
              {rightMetaText ? (
                <span className="text-zinc-400 font-sans tabular-nums shrink-0">
                  {rightMetaText}
                </span>
              ) : null}
            </div>
          ) : typeof progressPercent === "number" ? (
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs mt-1 select-none leading-none h-4">
              {progressPercent > 0 ? (
                <span className="text-zinc-300 font-medium font-sans tabular-nums truncate">
                  Đã xem {progressPercent}%
                </span>
              ) : (
                <span className="text-zinc-400 font-medium truncate">Mới mở</span>
              )}
              {updatedTimeAgo ? (
                <span className="text-zinc-400 font-sans tabular-nums shrink-0">{updatedTimeAgo}</span>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-zinc-400 mt-1 font-medium min-w-0 select-none leading-none h-4 font-sans tabular-nums">
              {displayYear ? (
                <span className="shrink-0">{displayYear}</span>
              ) : (
                <span className="text-zinc-500 shrink-0">{secondaryTag ? "Mới" : "Phim"}</span>
              )}
              {secondaryTag && (
                <>
                  <span className="text-zinc-600 shrink-0">•</span>
                  <span className="text-zinc-400 truncate min-w-0">{secondaryTag}</span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {showQuickActions && showTrailerModal && (
        <TrailerModal
          isOpen={true}
          onClose={() => setShowTrailerModal(false)}
          title={title}
          modalTrailerUrl={modalTrailerUrl}
        />
      )}
    </div>
  );
};

export const MediaCard = React.memo(MediaCardInner);
export default MediaCard;
