"use client";

import React, { useEffect, useRef } from "react";
import { Pin, Search, X } from "lucide-react";
import type { TvChannel } from "@/services/live/tv/service";
import { PlayingEqualizer } from "./PlayingEqualizer";
import { TvChannelLogo, splitTvChannelTitle } from "./TvChannelLogo";
import { ScrollablePillsRow } from "@/components/ui/ScrollablePillsRow";
import { PINNED_CATEGORY_ID } from "./hooks/useLiveTvFilters";

export interface LiveTvSidePanelProps {
  channels: TvChannel[];
  categories: string[];
  filteredChannels: TvChannel[];
  selectedTvChannel: TvChannel | null;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onlyFhd: boolean;
  onToggleOnlyFhd: () => void;
  isPlaying: boolean;
  onSelectChannel: (channel: TvChannel) => void;
  pinnedCount: number;
  pinnedChannelIdSet: Set<string>;
  onTogglePinChannel: (channelId: string) => void;
}

/**
 * Desktop 2-column Studio side panel locked to the exact height of the TV player
 * via parent grid `items-stretch` + `lg:absolute lg:inset-0` so long channel lists
 * scroll strictly inside the panel without overflowing the page layout.
 */
export function LiveTvSidePanel({
  channels,
  categories,
  filteredChannels,
  selectedTvChannel,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onlyFhd,
  onToggleOnlyFhd,
  isPlaying,
  onSelectChannel,
  pinnedCount,
  pinnedChannelIdSet,
  onTogglePinChannel,
}: LiveTvSidePanelProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const activeBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = listRef.current;
    const activeEl = activeBtnRef.current;
    if (!container || !activeEl) return;

    const itemTop = activeEl.offsetTop - container.offsetTop;
    const itemHeight = activeEl.clientHeight;
    const containerHeight = container.clientHeight;
    const currentScrollTop = container.scrollTop;

    if (
      itemTop < currentScrollTop ||
      itemTop + itemHeight > currentScrollTop + containerHeight
    ) {
      container.scrollTo({
        top: Math.max(0, itemTop - containerHeight / 2 + itemHeight / 2),
        behavior: "smooth",
      });
    }
  }, [selectedTvChannel?.id]);

  return (
    <aside
      aria-label="Danh sách chuyển kênh nhanh"
      className="hidden lg:block lg:col-span-4 xl:col-span-3 relative min-w-0"
    >
      <div className="lg:absolute lg:inset-0 flex flex-col rounded-2xl bg-zinc-950 p-3.5 gap-2.5 overflow-hidden shadow-xl shadow-black/50">
        {/* HEADER + LỌC FHD */}
        <div className="flex items-center justify-between gap-2 px-0.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-xs font-bold text-white truncate">
              Chuyển kênh nhanh
            </h3>
            <span className="text-[11px] font-medium font-sans tabular-nums text-zinc-400 shrink-0">
              {filteredChannels.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleOnlyFhd}
            aria-pressed={onlyFhd}
            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
              onlyFhd
                ? "bg-white text-zinc-950"
                : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.1] hover:text-white"
            }`}
          >
            FHD
          </button>
        </div>

        {/* Ô TÌM KÊNH NHANH */}
        <div className="relative shrink-0">
          <Search
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm kênh (VTV3, HTV7...)"
            aria-label="Tìm kênh truyền hình"
            className="w-full pl-8 pr-7 py-1.5 min-h-[36px] rounded-xl bg-zinc-900/90 border border-white/10 focus:border-white/25 text-xs text-white placeholder:text-zinc-400 focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Xóa từ khóa tìm kênh"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-0.5 cursor-pointer rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* DẢI LỌC NHÓM KÊNH CUỘN NGANG CÓ NÚT BẤM TRÁI / PHẢI */}
        <ScrollablePillsRow
          alwaysShowArrows
          scrollAmount={160}
          className="shrink-0"
          innerClassName="flex items-center gap-1 py-0.5 pr-8"
        >
          <button
            type="button"
            onClick={() => onSelectCategory("all")}
            className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              selectedCategory === "all"
                ? "bg-white text-zinc-950 font-semibold"
                : "bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white font-medium"
            }`}
          >
            Tất cả ({channels.length})
          </button>
          {pinnedCount > 0 && (
            <button
              type="button"
              onClick={() => onSelectCategory(PINNED_CATEGORY_ID)}
              className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                selectedCategory === PINNED_CATEGORY_ID
                  ? "bg-white text-zinc-950 font-semibold"
                  : "bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white font-medium"
              }`}
            >
              <Pin className="w-3 h-3 fill-current" />
              <span>Đã ghim ({pinnedCount})</span>
            </button>
          )}
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  isSelected
                    ? "bg-white text-zinc-950 font-semibold"
                    : "bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white font-medium"
                }`}
              >
                {cat.replace("Kênh ", "")}
              </button>
            );
          })}
        </ScrollablePillsRow>

        {/* DANH SÁCH KÊNH CUỘN BÊN TRONG */}
        <div
          ref={listRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1.5 pr-0.5 scrollbar-thin"
        >
          {filteredChannels.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Không tìm thấy kênh phù hợp.
            </div>
          ) : (
            filteredChannels.map((channel) => {
              const active = selectedTvChannel?.id === channel.id;
              const isPinned = pinnedChannelIdSet.has(channel.id);
              const { main, sub } = splitTvChannelTitle(channel.name);
              const shortQuality = channel.quality
                .replace(" 1080p", "")
                .replace(" 720p", "");

              return (
                <div
                  key={channel.id}
                  ref={active ? activeBtnRef : undefined}
                  className={`group flex items-center gap-1 rounded-xl pr-1.5 transition-colors min-w-0 ${
                    active
                      ? "bg-white/[0.11] text-white ring-1 ring-inset ring-white/20"
                      : "bg-white/[0.03] hover:bg-white/[0.08] text-zinc-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectChannel(channel)}
                    className="flex-1 flex items-center gap-2.5 p-2 text-left cursor-pointer min-w-0"
                  >
                    <span className="flex h-8 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-900 p-1">
                      <TvChannelLogo
                        logo={channel.logo}
                        name={channel.name}
                        size="sm"
                      />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="truncate text-xs font-semibold text-white leading-[1.35]">
                          {main}
                        </span>
                        {active && isPlaying && <PlayingEqualizer />}
                      </span>
                      <span className="flex items-center justify-between gap-1.5 mt-0.5 min-w-0">
                        <span className="truncate text-[11px] text-zinc-400 leading-[1.35]">
                          {sub || channel.category.replace("Kênh ", "")}
                        </span>
                        <span className="text-[10px] font-semibold text-zinc-400 uppercase shrink-0">
                          {shortQuality}
                        </span>
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePinChannel(channel.id)}
                    aria-label={isPinned ? `Bỏ ghim ${channel.name}` : `Ghim ${channel.name}`}
                    aria-pressed={isPinned}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                      isPinned
                        ? "text-netflix-red hover:text-rose-400"
                        : "text-zinc-500 hover:text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    }`}
                  >
                    <Pin className={`w-3.5 h-3.5 ${isPinned ? "fill-current" : ""}`} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}

export default LiveTvSidePanel;
