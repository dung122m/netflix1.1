"use client";

import React, {
  useEffect,
  useCallback,
  useSyncExternalStore,
  useMemo,
} from "react";
import Link from "next/link";
import {
  getWatchHistory,
  removeWatchHistoryItem,
  autoHydrateWatchHistory,
  updateWatchHistoryPoster,
  isContinueWatchingItem,
  isContinueWatchingEpisodeFinished,
  MIN_CONTINUE_WATCHING_PROGRESS_SECONDS,
  WatchHistoryItem,
} from "@/lib/watchHistory";
import { formatEpisodeName, isFullEpisodeLabel } from "@/lib/formatEpisode";
import { CarouselContainer } from "@/components/ui/CarouselContainer";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { MediaCard } from "@/components/browse/MediaCard";

export {
  isContinueWatchingItem,
  isContinueWatchingEpisodeFinished,
  MIN_CONTINUE_WATCHING_PROGRESS_SECONDS,
};

export const MAX_CONTINUE_WATCHING_DISPLAY = 15;

interface ContinueWatchingCardProps {
  item: WatchHistoryItem;
  index?: number;
  onRemove: (e: React.MouseEvent, slug: string) => void;
}

function ContinueWatchingCard({ item, index = 0, onRemove }: ContinueWatchingCardProps) {
  const isFinishedCurrentEpisode = isContinueWatchingEpisodeFinished(item);
  const advanceToNextEpisode = Boolean(isFinishedCurrentEpisode && item.nextEpisodeSlug);

  const targetEpisodeSlug = advanceToNextEpisode ? item.nextEpisodeSlug : item.episodeSlug;
  const targetEpisodeName = advanceToNextEpisode
    ? item.nextEpisodeName || item.nextEpisodeSlug
    : item.episodeName;

  const progressPercent = advanceToNextEpisode
    ? 0
    : item.durationSeconds && item.durationSeconds > 0 && typeof item.progressSeconds === "number"
      ? Math.min(100, Math.max(0, Math.round((item.progressSeconds / item.durationSeconds) * 100)))
      : 0;

  const remainingMinutes =
    !advanceToNextEpisode &&
    item.durationSeconds &&
    item.durationSeconds > 0 &&
    typeof item.progressSeconds === "number"
      ? Math.max(1, Math.round((item.durationSeconds - item.progressSeconds) / 60))
      : null;

  const remainingLabel = (() => {
    if (!remainingMinutes || remainingMinutes <= 0) return undefined;
    if (remainingMinutes < 60) return `Còn ${remainingMinutes}p`;
    const hours = Math.floor(remainingMinutes / 60);
    const mins = remainingMinutes % 60;
    return mins > 0 ? `Còn ${hours}g ${mins}p` : `Còn ${hours}g`;
  })();

  const statusLabel = (() => {
    if (advanceToNextEpisode && targetEpisodeName) {
      return `Tiếp: ${formatEpisodeName(targetEpisodeName)}`;
    }
    if (targetEpisodeName && !isFullEpisodeLabel(targetEpisodeName)) {
      const epText = formatEpisodeName(targetEpisodeName);
      return remainingLabel ? `${epText} • ${remainingLabel}` : epText;
    }
    return remainingLabel || "Xem tiếp";
  })();

  const handlePosterResolved = useCallback(
    (resolvedUrl: string) => {
      if (resolvedUrl && item.slug && !item.poster?.includes("image.tmdb.org")) {
        updateWatchHistoryPoster(item.slug, resolvedUrl);
      }
    },
    [item.slug, item.poster]
  );

  return (
    <div className="flex-none w-[144px] sm:w-[175px] md:w-[196px] snap-start select-none">
      <MediaCard
        slug={item.slug}
        title={item.title}
        origin_name={item.origin_name}
        posterUrl={item.poster}
        thumbUrl={item.thumb}
        tmdbId={item.tmdbId}
        year={item.year}
        quality={item.quality}
        genre={item.category}
        type_name={item.type}
        itemType={item.type === "series" ? "series" : targetEpisodeSlug ? "episode" : "movie"}
        seriesSlug={item.slug}
        episodeSlug={targetEpisodeSlug}
        episodeName={targetEpisodeName}
        priority={index < 8}
        progressPercent={progressPercent}
        statusText={statusLabel}
        showQuickActions={false}
        hideEpisodeBadge={true}
        onRemove={(e) => onRemove(e, item.slug)}
        removeTooltip="Xoá khỏi danh sách tiếp tục xem"
        onPosterResolved={handlePosterResolved}
      />
    </div>
  );
}

const emptyArray: WatchHistoryItem[] = [];
let cachedSnapshot: WatchHistoryItem[] = emptyArray;
let cachedRawHistory: WatchHistoryItem[] | null = null;
let cachedVersion = -1;
let currentVersion = 0;

function subscribeWatchHistory(callback: () => void) {
  const handleUpdate = () => {
    currentVersion++;
    callback();
  };
  const handleStorage = (e: StorageEvent) => {
    if (e.key === "nanaflix_watch_history") {
      currentVersion++;
      callback();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("watch-history-updated", handleUpdate);
    window.addEventListener("watchHistoryUpdated", handleUpdate);
    window.addEventListener("watched-episodes-updated", handleUpdate);
    window.addEventListener("watch-progress-updated", handleUpdate);
    window.addEventListener("storage", handleStorage);
  }

  return () => {
    if (typeof window !== "undefined") {
      window.removeEventListener("watch-history-updated", handleUpdate);
      window.removeEventListener("watchHistoryUpdated", handleUpdate);
      window.removeEventListener("watched-episodes-updated", handleUpdate);
      window.removeEventListener("watch-progress-updated", handleUpdate);
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function getWatchHistorySnapshot(): WatchHistoryItem[] {
  if (typeof window === "undefined") return emptyArray;
  const latestHistory = getWatchHistory();
  if (currentVersion !== cachedVersion || latestHistory !== cachedRawHistory) {
    cachedRawHistory = latestHistory;
    const filtered = latestHistory.filter(isContinueWatchingItem);
    cachedSnapshot = filtered.length > 0 ? filtered : emptyArray;
    cachedVersion = currentVersion;
  }
  return cachedSnapshot;
}

function getServerSnapshot(): WatchHistoryItem[] {
  return emptyArray;
}

export interface ContinueWatchingRowProps {
  className?: string;
}

function ContinueWatchingRowInner({ className }: ContinueWatchingRowProps = {}) {
  const allItems = useSyncExternalStore(
    subscribeWatchHistory,
    getWatchHistorySnapshot,
    getServerSnapshot
  );

  const displayItems = useMemo(
    () => allItems.slice(0, MAX_CONTINUE_WATCHING_DISPLAY),
    [allItems]
  );

  useEffect(() => {
    // Chạy bù đắp metadata ngầm sau 2s delay, không block tải trang
    const timer = setTimeout(() => {
      autoHydrateWatchHistory().catch(() => {});
    }, 2000);

    return () => clearTimeout(timer);
  }, []);

  const handleRemove = useCallback((e: React.MouseEvent, slug: string) => {
    e.preventDefault();
    e.stopPropagation();
    currentVersion++;
    removeWatchHistoryItem(slug);
  }, []);

  // Nếu người dùng không có lịch sử xem: Ẩn hoàn toàn (0px, không render skeleton gây giật trang)
  if (displayItems.length === 0) {
    return null;
  }

  return (
    <section className={`px-4 md:px-8 my-5 sm:my-7 relative z-30 w-full select-none ${className || ""}`}>
      <SectionHeader
        variant="compact"
        title="Tiếp tục xem"
        actions={
          <Link
            href="/my-list?tab=history"
            prefetch={false}
            className="text-xs sm:text-sm text-zinc-400 hover:text-white transition font-medium"
          >
            Xem tất cả
          </Link>
        }
      />

      {/* KHUNG CAROUSEL CÓ NÚT ĐIỀU HƯỚNG TRÁI/PHẢI CHUẨN NETFLIX */}
      <CarouselContainer
        resetTrigger={displayItems}
        watchTrigger={displayItems}
        cardSelector=".snap-start"
        boundaryThreshold={8}
        navOffsetClass="top-[38%]"
        leftAriaLabel="Cuộn danh sách đang xem sang trái"
        rightAriaLabel="Cuộn danh sách đang xem sang phải"
        className="gap-3.5 sm:gap-4 md:gap-5 px-3 sm:px-4 scroll-pl-3 sm:scroll-pl-4 py-3 sm:py-4"
      >
        {displayItems.map((item, idx) => (
          <ContinueWatchingCard key={item.slug} item={item} index={idx} onRemove={handleRemove} />
        ))}
      </CarouselContainer>
    </section>
  );
}

export const ContinueWatchingRow = React.memo(ContinueWatchingRowInner);
export default ContinueWatchingRow;
