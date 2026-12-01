"use client";

import React, { useState, useCallback } from "react";
import Image, { ImageProps } from "next/image";
import { useMoviePosterFallback, persistPosterCacheEntry } from "@/hooks/useMoviePosterFallback";
import { isSlowProviderSourceUrl } from "@/lib/movieMedia";

export interface MoviePosterImageProps extends Omit<ImageProps, "src" | "alt"> {
  src?: string | null;
  alt: string;
  slug?: string;
  title?: string;
  origin_name?: string;
  year?: string | number;
  type?: string;
  tmdbId?: string | number;
  preferBackdrop?: boolean;
  fallbackSrc?: string;
  onPosterResolved?: (resolvedUrl: string) => void;
  onImageLoadedChange?: (loaded: boolean) => void;
}

/**
 * Component hiển thị Poster / Backdrop chuẩn thống nhất cho toàn dự án:
 * 1. Ưu tiên tuyệt đối TMDb CDN chính hãng (`image.tmdb.org`).
 * 2. Nếu là nguồn phimimg/nguonc hoặc rỗng, tự động nâng cấp qua `useMoviePosterFallback`.
 * 3. Dùng `<img>` nhẹ cho mode `fill` để tránh overhead wrapper trên hàng trăm thẻ phim.
 */
export function MoviePosterImage({
  src,
  alt,
  slug,
  title,
  origin_name,
  year,
  type,
  tmdbId,
  preferBackdrop = false,
  fallbackSrc = "/default-poster.jpg",
  unoptimized = true,
  fill,
  sizes,
  priority,
  loading,
  decoding = "async",
  quality: _quality,
  onPosterResolved,
  onImageLoadedChange,
  onLoad,
  className = "",
  ...rest
}: MoviePosterImageProps) {
  const rawSrc = src ? String(src).trim() : "";
  const isBrokenOrEmpty = !rawSrc || rawSrc.includes("/default-");
  const isSlow = isSlowProviderSourceUrl(rawSrc);

  const { displaySrc, triggerFallback } = useMoviePosterFallback({
    slug,
    title,
    origin_name,
    year,
    type,
    tmdbId,
    initialSrc: rawSrc,
    preferBackdrop,
    enabled: isBrokenOrEmpty || isSlow,
    upgradePhimimg: true,
  });

  const [failedState, setFailedState] = useState<{ src: string; triggered: boolean } | null>(null);
  const candidateSrc = displaySrc || rawSrc || fallbackSrc;
  const hasError = Boolean(candidateSrc && failedState?.src === candidateSrc);
  const finalSrc = hasError || !candidateSrc ? fallbackSrc : candidateSrc;

  const checkCompleteRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (node && node.complete && node.naturalWidth > 0) {
        onImageLoadedChange?.(true);
      }
    },
    [onImageLoadedChange]
  );

  const handleImageError = useCallback(() => {
    if (!isBrokenOrEmpty && failedState?.src !== candidateSrc) {
      triggerFallback();
    }
    setFailedState({ src: candidateSrc, triggered: true });
    onImageLoadedChange?.(false);
  }, [isBrokenOrEmpty, failedState?.src, candidateSrc, triggerFallback, onImageLoadedChange]);

  const handleImageLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
      const loadedUrl = e.currentTarget?.currentSrc || e.currentTarget?.src || finalSrc;
      if (loadedUrl && loadedUrl.includes("image.tmdb.org") && slug) {
        persistPosterCacheEntry(slug, loadedUrl);
        onPosterResolved?.(loadedUrl);
      }
      onImageLoadedChange?.(true);
      onLoad?.(e);
    },
    [finalSrc, slug, onPosterResolved, onImageLoadedChange, onLoad]
  );

  if (!finalSrc) {
    return null;
  }

  if (fill) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        ref={checkCompleteRef}
        src={finalSrc}
        alt={alt}
        sizes={sizes}
        loading={priority ? "eager" : loading || "lazy"}
        decoding={decoding}
        fetchPriority={priority ? "high" : "auto"}
        referrerPolicy="no-referrer"
        className={`absolute inset-0 w-full h-full ${className}`}
        onLoad={handleImageLoad}
        onError={handleImageError}
      />
    );
  }

  return (
    <Image
      src={finalSrc}
      alt={alt}
      unoptimized={unoptimized}
      sizes={sizes}
      priority={priority}
      loading={loading}
      decoding={decoding}
      referrerPolicy="no-referrer"
      className={className}
      onLoad={handleImageLoad}
      onError={handleImageError}
      {...rest}
    />
  );
}
