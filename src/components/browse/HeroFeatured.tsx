"use client";

import React, { useEffect, useMemo, useState, useRef } from "react";
import { isInWatchlist, toggleWatchlist } from "@/lib/watchlist";
import { toast } from "@/components/ui/Toast";
import { computeHeroMovieMeta, type HeroMovie } from "./heroMovieHelpers";
import { useHeroTrailerPlayer } from "./hooks/useHeroTrailerPlayer";
import { HeroContentOverlay } from "./HeroContentOverlay";

export type { HeroMovie };

function HeroResponsivePicture({
  desktopSrc,
  mobileSrc,
  alt,
  priority = false,
  onError,
}: {
  desktopSrc: string;
  mobileSrc: string;
  alt: string;
  priority?: boolean;
  onError?: () => void;
}) {
  return (
    <picture className="block w-full h-full">
      <source media="(min-width: 640px)" srcSet={desktopSrc} />
      <img
        src={mobileSrc}
        alt={alt}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className="w-full h-full object-cover object-[center_20%] sm:object-[center_25%]"
        onError={onError}
      />
    </picture>
  );
}

const HeroFeaturedInner: React.FC<{ movies?: HeroMovie[] }> = ({
  movies: initialMovies = [],
}) => {
  const [heroMovies, setHeroMovies] = useState<HeroMovie[]>(() => initialMovies);

  // Đồng bộ khi initialMovies từ Server Component thay đổi
  useEffect(() => {
    if (initialMovies && initialMovies.length > 0) {
      setHeroMovies(initialMovies);
    }
  }, [initialMovies]);

  // Luôn đảm bảo Hero Banner lấy từ Top phim thịnh hành TMDB
  useEffect(() => {
    let isCancelled = false;

    let isFresh = false;
    // 1. Chỉ đọc nhanh từ localStorage khi SSR chưa cấp đủ Hero trending slides
    const hasServerTrending =
      initialMovies.length >= 3 && initialMovies.some((m) => Boolean(m?.isTrending));
    if (hasServerTrending) {
      isFresh = true;
    } else {
      try {
        const rawCache = localStorage.getItem("nanaflix_ranking_cache_v8");
        if (rawCache) {
          const parsed = JSON.parse(rawCache);
          if (Array.isArray(parsed?.week) && parsed.week.length >= 3) {
            const cachedTrending = parsed.week.slice(0, 8).map((m: HeroMovie) => ({
              ...m,
              isTrending: true,
            }));
            setHeroMovies((prev) => {
              const currentIsTrending = prev.some((m) => m?.isTrending);
              if (!currentIsTrending || cachedTrending[0]?.slug !== prev[0]?.slug) {
                return cachedTrending;
              }
              return prev;
            });
            if (parsed?.timestamp && Date.now() - parsed.timestamp < 30 * 60 * 1000) {
              isFresh = true;
            }
          }
        }
      } catch { }
    }

    // 2. Fetch SWR /api/trending-tmdb?type=week&limit=20 (Chỉ cần thiết khi Server chưa có đủ 3 phim)
    if (!isFresh && initialMovies.length < 3) {
      const fetchTrendingHero = async () => {
        try {
          const res = await fetch("/api/trending-tmdb?type=week&limit=20");
          if (!res.ok) return;
          const data = await res.json();
          if (isCancelled) return;
          if (Array.isArray(data?.items) && data.items.length >= 3) {
            const trendingList = data.items.slice(0, 8).map((m: HeroMovie) => ({
              ...m,
              isTrending: true,
            }));
            setHeroMovies(trendingList);
          }
        } catch { }
      };

      fetchTrendingHero();
    }

    // 3. Lắng nghe event khi TmdbTopTrending cập nhật dữ liệu
    const handleTrendingUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ week?: HeroMovie[] }>;
      if (Array.isArray(customEvent.detail?.week) && customEvent.detail.week.length >= 3) {
        const trendingList = customEvent.detail.week.slice(0, 8).map((m) => ({
          ...m,
          isTrending: true,
        }));
        setHeroMovies(trendingList);
      }
    };

    window.addEventListener("nanaflix_tmdb_trending_updated", handleTrendingUpdated);
    return () => {
      isCancelled = true;
      window.removeEventListener("nanaflix_tmdb_trending_updated", handleTrendingUpdated);
    };
  }, [initialMovies]);

  const slides = useMemo(() => (heroMovies || []).slice(0, 8), [heroMovies]);
  const [{ current: index, prev: prevIndex, hasSlid }, setSlideState] = useState({
    current: 0,
    prev: null as number | null,
    hasSlid: false,
  });
  const setIndex: React.Dispatch<React.SetStateAction<number>> = React.useCallback(
    (updater) => {
      setSlideState((state) => {
        const next =
          typeof updater === "function" ? updater(state.current) : updater;
        if (next === state.current) return state;
        return {
          current: next,
          prev: state.current,
          hasSlid: true,
        };
      });
    },
    [],
  );
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);

  const heroRef = useRef<HTMLElement>(null);
  const currentSlug = slides[index]?.slug;
  const [failedHeroImages, setFailedHeroImages] = useState<
    Record<string, boolean>
  >({});

  // Preload backdrop images: Chỉ đón đầu 1 slide kế tiếp để tiết kiệm băng thông và giải phóng CPU lúc nạp trang
  useEffect(() => {
    if (typeof window === "undefined" || !slides.length) return;
    const nextIdx = (index + 1) % slides.length;
    const nextSlide = slides[nextIdx];
    if (!nextSlide) return;
    const slideMeta = computeHeroMovieMeta(nextSlide, nextSlide.slug, {}, {});
    const isWideViewport =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 640px)").matches;
    const preloadTargetSrc = isWideViewport
      ? slideMeta.heroImageSrc
      : slideMeta.mobileHeroImageSrc;
    if (preloadTargetSrc && preloadTargetSrc !== "/default-hero.jpg") {
      const img = new window.Image();
      img.src = preloadTargetSrc;
    }
  }, [slides, index]);

  useEffect(() => {
    setIndex((prev) => (prev >= slides.length && slides.length > 0 ? 0 : prev));
  }, [slides.length, setIndex]);

  const [inWatchlist, setInWatchlist] = useState(false);
  useEffect(() => {
    if (currentSlug) {
      setInWatchlist(isInWatchlist(currentSlug));
    }
    const handleSync = () => {
      if (currentSlug) {
        setInWatchlist(isInWatchlist(currentSlug));
      }
    };
    window.addEventListener("watchlist-updated", handleSync);
    return () => window.removeEventListener("watchlist-updated", handleSync);
  }, [currentSlug]);

  const {
    synopsisMap,
    isDesktop,
    isHeroVisible,
    isDocumentVisible,
    activeTrailerId,
    activeTrailerEmbedUrl,
    isTrailerReady,
    isHeroMuted,
    failedTrailerMap,
    heroIframeRef,
    handleTrailerIframeLoad,
    handleToggleHeroMute,
    goPrev,
    goNext,
    goToSlide,
  } = useHeroTrailerPlayer({
    slides,
    index,
    setIndex,
    setDirection,
    paused,
    heroRef,
  });

  // Touch Swipe Gesture (Mobile)
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef<number>(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (slides.length <= 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    touchStartTimeRef.current = Date.now();
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) {
      return;
    }
    const touch = e.changedTouches[0];
    if (!touch) return;

    const deltaX = touch.clientX - touchStartXRef.current;
    const deltaY = touch.clientY - touchStartYRef.current;
    const deltaTime = Date.now() - touchStartTimeRef.current;

    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (deltaTime > 650) return;

    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    if (absX >= 45 && absX > absY * 1.3) {
      if (deltaX < 0) {
        goNext();
      } else {
        goPrev();
      }
    }
  };

  // Keyboard navigation
  useEffect(() => {
    if (!isHeroVisible || slides.length <= 1) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        goPrev();
      } else if (e.key === "ArrowRight") {
        goNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isHeroVisible, slides.length, goNext, goPrev]);

  if (slides.length === 0) return null;

  const featuredMovie = slides[index];
  const meta = computeHeroMovieMeta(
    featuredMovie,
    currentSlug,
    synopsisMap,
    failedHeroImages,
  );
  const prevSlide = prevIndex !== null ? slides[prevIndex] : undefined;
  const prevMeta = prevSlide
    ? computeHeroMovieMeta(prevSlide, prevSlide.slug, {}, failedHeroImages)
    : null;

  const handleToggleWatchlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!featuredMovie || !featuredMovie.slug) return;
    const added = toggleWatchlist({
      slug: featuredMovie.slug,
      title: meta.title,
      imageUrl:
        featuredMovie.imageUrl ||
        featuredMovie.poster_url ||
        featuredMovie.thumb_url ||
        "/default-poster.jpg",
      year: featuredMovie.year,
      genre: meta.genresList.join(", "),
      time: meta.cleanDuration || undefined,
    });
    setInWatchlist(added);
    if (added) {
      toast.success(`Đã thêm "${meta.title}" vào Danh sách của tôi!`);
    } else {
      toast.info("Đã xóa khỏi Danh sách của tôi.");
    }
  };

  return (
    <section
      ref={heroRef}
      className="hero-cinema-section keep-dark-cinema relative h-[68svh] sm:h-[75svh] md:h-[82svh] min-h-[460px] sm:min-h-[540px] max-h-[850px] w-full overflow-hidden bg-black select-none group/hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* 1. HÌNH NỀN HERO BANNER */}
      <div className="absolute inset-0 z-0 overflow-hidden bg-zinc-950">
        {prevMeta && prevSlide && (
          <div
            key={`prev-${prevIndex}`}
            aria-hidden="true"
            className={`absolute inset-0 z-0 select-none pointer-events-none ${
              direction > 0 ? "hero-slide-exit-next" : "hero-slide-exit-prev"
            }`}
          >
            <HeroResponsivePicture
              desktopSrc={prevMeta.heroImageSrc}
              mobileSrc={prevMeta.mobileHeroImageSrc}
              alt=""
            />
          </div>
        )}
        <div
          key={index}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && prevIndex !== null) {
              setSlideState((state) =>
                state.prev === null ? state : { ...state, prev: null },
              );
            }
          }}
          className={`absolute inset-0 z-[1] select-none ${
            hasSlid
              ? direction > 0
                ? "hero-slide-enter-next"
                : "hero-slide-enter-prev"
              : ""
          }`}
        >
          <HeroResponsivePicture
            desktopSrc={meta.heroImageSrc}
            mobileSrc={meta.mobileHeroImageSrc}
            alt={meta.title}
            priority={index === 0}
            onError={() => {
              if (currentSlug && !failedHeroImages[currentSlug]) {
                setFailedHeroImages((prev) => ({
                  ...prev,
                  [currentSlug]: true,
                }));
              }
            }}
          />
        </div>
      </div>

      {/* 1.1 TRAILER CHẠY NỀN TRÊN DESKTOP (Giữ iframe ổn định khi cuộn qua Hero, chỉ pause & ẩn nhẹ để tránh khựng main-thread khi unmount) */}
      {isDesktop &&
        activeTrailerEmbedUrl &&
        !failedTrailerMap[currentSlug || ""] && (
          <div
            translate="no"
            aria-hidden={!isHeroVisible || !isDocumentVisible}
            className={`notranslate absolute inset-0 z-0 overflow-hidden pointer-events-none transition-opacity duration-500 ${
              isTrailerReady && isHeroVisible && isDocumentVisible
                ? "opacity-100"
                : "opacity-0"
            }`}
          >
            <iframe
              key={`hero-trailer-${activeTrailerId}`}
              ref={heroIframeRef}
              src={activeTrailerEmbedUrl}
              translate="no"
              style={{
                width: "max(100%, 1512px)",
                aspectRatio: "16 / 9",
                minHeight: "100%",
                transform: "translate3d(-50%, -50%, 0) scale(1.12)",
                WebkitTransform: "translate3d(-50%, -50%, 0) scale(1.12)",
                backfaceVisibility: "hidden",
                WebkitBackfaceVisibility: "hidden",
                outline: "none",
              }}
              className="notranslate absolute top-1/2 left-1/2 max-w-none border-0 object-cover pointer-events-none select-none"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              title={`Trailer ${meta.title}`}
              onLoad={handleTrailerIframeLoad}
            />
          </div>
        )}

      {/* 2. CÁC LỚP MÀNG GRADIENT ĐIỆN ẢNH */}
      <div className="hidden sm:block absolute inset-y-0 left-0 w-[62%] lg:w-[54%] bg-gradient-to-r from-black/85 via-black/45 to-transparent pointer-events-none z-[1]" />
      <div className="absolute inset-x-0 bottom-0 h-72 sm:h-80 bg-gradient-to-t from-black via-black/75 sm:via-black/65 via-35% to-transparent pointer-events-none z-[1]" />
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/75 via-black/30 to-transparent pointer-events-none z-[1]" />

      {/* 3 & 4. NỘI DUNG & ĐIỀU HƯỚNG SLIDE */}
      <HeroContentOverlay
        slides={slides}
        index={index}
        hasSlid={hasSlid}
        paused={paused}
        featuredMovie={featuredMovie}
        currentSlug={currentSlug}
        meta={meta}
        inWatchlist={inWatchlist}
        isDesktop={isDesktop}
        failedTrailerMap={failedTrailerMap}
        activeTrailerEmbedUrl={activeTrailerEmbedUrl}
        isTrailerReady={isTrailerReady}
        isHeroMuted={isHeroMuted}
        onToggleWatchlist={handleToggleWatchlist}
        onGoPrev={goPrev}
        onGoNext={goNext}
        onGoToSlide={goToSlide}
        onToggleHeroMute={handleToggleHeroMute}
      />
    </section>
  );
};

export const HeroFeatured = React.memo(HeroFeaturedInner);
export default HeroFeatured;
