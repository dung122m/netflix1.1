"use client";

import React, { useState, useEffect } from "react";
import { Bookmark, Check } from "lucide-react";
import { isInWatchlist, toggleWatchlist } from "@/lib/watchlist";
import { toast } from "@/components/ui/Toast";

interface WatchlistButtonProps {
  movie: {
    slug: string;
    title: string;
    origin_name?: string;
    tmdbId?: string | number;
    poster?: string;
    imageUrl?: string;
    year?: string | number;
    quality?: string;
    category?: string;
    genre?: string;
    time?: string;
    itemType?: "movie" | "series" | "episode";
    seriesSlug?: string;
    seriesTitle?: string;
    episodeSlug?: string;
    episodeName?: string;
    seasonName?: string;
  };
  variant?: "badge" | "button" | "icon" | "player";
  className?: string;
  label?: string;
  mobileLabel?: string;
  savedLabel?: string;
  savedMobileLabel?: string;
}

export const WatchlistButton: React.FC<WatchlistButtonProps> = ({
  movie,
  variant = "badge",
  className = "",
  label,
  mobileLabel,
  savedLabel,
  savedMobileLabel,
}) => {
  const [inList, setInList] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setInList(isInWatchlist(movie.slug));

    const handleSync = () => {
      setInList(isInWatchlist(movie.slug));
    };

    window.addEventListener("watchlist-updated", handleSync);
    return () => {
      window.removeEventListener("watchlist-updated", handleSync);
    };
  }, [movie.slug]);

  const handleToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const added = toggleWatchlist({
      slug: movie.slug,
      title: movie.title,
      origin_name: movie.origin_name,
      tmdbId: movie.tmdbId,
      imageUrl: movie.imageUrl || movie.poster || "/default-poster.jpg",
      poster: movie.poster || movie.imageUrl,
      year: movie.year,
      genre: movie.genre || movie.category,
      category: movie.category || movie.genre,
      quality: movie.quality,
      time: movie.time,
      itemType: movie.itemType,
      seriesSlug: movie.seriesSlug,
      seriesTitle: movie.seriesTitle,
      episodeSlug: movie.episodeSlug,
      episodeName: movie.episodeName,
      seasonName: movie.seasonName,
    });

    setInList(added);
    if (added) {
      toast.success(`Đã thêm "${movie.title}" vào Danh sách yêu thích!`);
    } else {
      toast.info(`Đã xóa khỏi Danh sách yêu thích.`);
    }
  };

  if (!mounted) {
    // Skeleton placeholder to prevent hydration layout shift
    return (
      <button
        type="button"
        disabled
        className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.06] px-3 sm:px-3.5 h-9 text-xs sm:text-sm font-medium text-zinc-500 opacity-60 flex-shrink-0 whitespace-nowrap ${className}`}
      >
        <Bookmark className="h-3.5 w-3.5 flex-shrink-0" />
        <span className="whitespace-nowrap sm:hidden">{mobileLabel || "Lưu"}</span>
        <span className="whitespace-nowrap hidden sm:inline">{label || "Lưu"}</span>
      </button>
    );
  }

  // Variant dành riêng cho thanh công cụ dưới Player
  if (variant === "player") {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={inList ? "Bỏ lưu khỏi danh sách yêu thích" : "Lưu vào danh sách yêu thích"}
        className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full transition-colors cursor-pointer text-xs active:scale-95 whitespace-nowrap ${
          inList
            ? "bg-netflix-red/20 text-netflix-red font-semibold"
            : "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white"
        } ${className}`}
      >
        {inList ? (
          <>
            <Check className="w-3.5 h-3.5 text-netflix-red flex-shrink-0" />
            <span>{savedLabel || "Đã lưu"}</span>
          </>
        ) : (
          <>
            <Bookmark className="w-3.5 h-3.5 text-zinc-300 flex-shrink-0" />
            <span>{label || "Lưu"}</span>
          </>
        )}
      </button>
    );
  }

  // Variant nút bấm chính (Badge / Action Toolbar trên trang chi tiết phim)
  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={inList ? "Đã lưu vào danh sách yêu thích" : "Thêm vào danh sách yêu thích"}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full transition-colors cursor-pointer active:scale-95 px-3 sm:px-3.5 h-9 text-xs sm:text-sm font-medium flex-shrink-0 whitespace-nowrap ${
        inList
          ? "bg-netflix-red/20 text-netflix-red hover:bg-netflix-red/30"
          : "bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12] hover:text-white"
      } ${className}`}
    >
      {inList ? (
        <>
          <Check className="w-3.5 h-3.5 text-netflix-red flex-shrink-0" />
          <span className="whitespace-nowrap sm:hidden">{savedMobileLabel || "Đã lưu"}</span>
          <span className="whitespace-nowrap hidden sm:inline">{savedLabel || (label ? "Đã lưu" : "Đã lưu")}</span>
        </>
      ) : (
        <>
          <Bookmark className="h-3.5 w-3.5 text-zinc-300 flex-shrink-0" />
          <span className="whitespace-nowrap sm:hidden">{mobileLabel || "Lưu"}</span>
          <span className="whitespace-nowrap hidden sm:inline">{label || "Yêu thích"}</span>
        </>
      )}
    </button>
  );
};

export default WatchlistButton;
