"use client";

import React, { useState, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { Clock, Search, X, ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { WatchHistoryItem } from "@/lib/watchHistory";
import { MediaCard } from "@/components/browse/MediaCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { PaginationControl } from "@/components/ui/PaginationControl";
import {
  formatTimeAgo,
  filterAndPaginateHistory,
  type HistorySortOrder,
} from "./myListFormatters";

function HistoryCardItem({
  item,
  index = 0,
  onRemove,
}: {
  item: WatchHistoryItem;
  index?: number;
  onRemove: (slug: string) => void;
}) {
  const progressPercent =
    item.progressSeconds && item.durationSeconds && item.durationSeconds > 0
      ? Math.min(100, Math.round((item.progressSeconds / item.durationSeconds) * 100))
      : 0;

  return (
    <MediaCard
      slug={item.slug}
      title={item.title}
      origin_name={item.origin_name}
      tmdbId={item.tmdbId}
      imageUrl={item.poster || item.thumb || ""}
      posterUrl={item.poster}
      thumbUrl={item.thumb}
      year={item.year}
      genre={item.category || ""}
      quality={item.quality}
      country={item.country}
      type_name={item.type}
      episodeSlug={item.episodeSlug}
      episodeName={item.episodeName}
      progressPercent={progressPercent}
      priority={index < 12}
      onRemove={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onRemove(item.slug);
      }}
      removeTooltip="Xóa khỏi lịch sử xem"
      updatedTimeAgo={item.updatedAt ? formatTimeAgo(item.updatedAt) : undefined}
    />
  );
}

interface MyListHistoryTabProps {
  history: WatchHistoryItem[];
  pageSize: number;
  onRemove: (slug: string) => void;
}

export function MyListHistoryTab({
  history,
  pageSize,
  onRemove,
}: MyListHistoryTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<HistorySortOrder>("recent");
  const [currentPage, setCurrentPage] = useState(1);
  const topAnchorRef = useRef<HTMLDivElement>(null);

  const {
    items: pageItems,
    totalFiltered,
    totalPages,
    currentPage: safePage,
    pages,
  } = useMemo(
    () =>
      filterAndPaginateHistory(history, {
        query: searchQuery,
        sortOrder,
        currentPage,
        pageSize,
      }),
    [history, searchQuery, sortOrder, currentPage, pageSize],
  );

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  }, []);

  const handleSortChange = useCallback((order: HistorySortOrder) => {
    setSortOrder(order);
    setCurrentPage(1);
  }, []);

  const handlePageChange = useCallback((nextPage: number) => {
    setCurrentPage(nextPage);
    if (topAnchorRef.current) {
      const rect = topAnchorRef.current.getBoundingClientRect();
      const targetY = window.scrollY + rect.top - 84;
      window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
    }
  }, []);

  if (history.length === 0) {
    return (
      <EmptyState
        icon={<Clock className="h-9 w-9 text-zinc-500" />}
        title="Chưa có lịch sử xem phim"
        description="Các bộ phim và tập phim bạn thưởng thức sẽ tự động xuất hiện tại đây để bạn có thể dễ dàng xem tiếp bất cứ lúc nào."
        action={
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg bg-netflix-red px-6 py-3 text-sm sm:text-base font-bold text-white transition hover:brightness-110 shadow-lg"
          >
            Xem phim ngay
          </Link>
        }
      />
    );
  }

  const hasActiveSearch = searchQuery.trim().length > 0;

  return (
    <div ref={topAnchorRef} className="rounded-2xl bg-gradient-to-b from-zinc-900/40 to-transparent py-3 sm:py-4 md:py-5 px-0">
      {/* THANH CÔNG CỤ LỊCH SỬ: TÌM NHANH + ĐẢO THỨ TỰ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 mb-4 sm:mb-5">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex items-center flex-1 sm:max-w-xs min-h-[40px] rounded-xl bg-zinc-900/90 border border-white/10 focus-within:border-white/25 px-3 gap-2 transition-colors">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Tìm phim trong lịch sử..."
              aria-label="Tìm phim trong lịch sử xem"
              className="w-full bg-transparent text-sm text-white placeholder:text-zinc-400 outline-none min-w-0"
            />
            {hasActiveSearch && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                aria-label="Xóa từ khóa tìm kiếm"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {hasActiveSearch && (
            <span className="text-xs text-zinc-400 font-sans tabular-nums whitespace-nowrap shrink-0">
              {totalFiltered} kết quả
            </span>
          )}
        </div>

        {/* ĐẢO THỨ TỰ: MỚI XEM <-> XEM TỪ ĐẦU */}
        <div
          role="group"
          aria-label="Sắp xếp lịch sử xem"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-900/90 shadow-md shadow-black/40 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            onClick={() => handleSortChange("recent")}
            aria-pressed={sortOrder === "recent"}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-netflix-red ${
              sortOrder === "recent"
                ? "bg-white/[0.12] text-white font-semibold"
                : "text-zinc-400 hover:text-white hover:bg-white/[0.04] font-medium"
            }`}
          >
            <ArrowDownWideNarrow className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Mới xem</span>
          </button>
          <button
            type="button"
            onClick={() => handleSortChange("oldest")}
            aria-pressed={sortOrder === "oldest"}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-netflix-red ${
              sortOrder === "oldest"
                ? "bg-white/[0.12] text-white font-semibold"
                : "text-zinc-400 hover:text-white hover:bg-white/[0.04] font-medium"
            }`}
          >
            <ArrowUpNarrowWide className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Xem từ đầu</span>
          </button>
        </div>
      </div>

      {pageItems.length === 0 ? (
        <EmptyState
          icon={<Search className="h-8 w-8 text-zinc-500" />}
          title="Không tìm thấy phim phù hợp"
          description={`Không có phim nào trong lịch sử khớp với "${searchQuery.trim()}".`}
          action={
            <button
              type="button"
              onClick={() => handleSearchChange("")}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer active:scale-95"
            >
              Xóa từ khóa
            </button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4 md:gap-5">
            {pageItems.map((item, index) => (
              <HistoryCardItem
                key={`${item.slug}_${item.episodeSlug || ""}_${index}`}
                item={item}
                index={index}
                onRemove={onRemove}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <PaginationControl
              currentPage={safePage}
              totalPages={totalPages}
              pages={pages}
              onPageChange={handlePageChange}
            />
          )}
        </>
      )}
    </div>
  );
}

