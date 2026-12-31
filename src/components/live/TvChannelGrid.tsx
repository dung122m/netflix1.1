"use client";

import React from "react";
import { ChevronLeft, ChevronRight, Pin, RotateCcw, Search } from "lucide-react";
import { TvChannel } from "@/services/live/tv/service";
import { PlayingEqualizer } from "./PlayingEqualizer";
import { TvChannelLogo, getPageNumbers, splitTvChannelTitle } from "./TvChannelLogo";
import { TV_CHANNELS_PER_PAGE } from "./hooks/useLiveTvFilters";

export interface TvChannelGridProps {
  viewMode: "grid" | "list";
  displayedChannels: TvChannel[];
  filteredChannelsCount: number;
  selectedTvChannel: TvChannel | null;
  isPlaying: boolean;
  safePage: number;
  totalPages: number;
  onSelectChannel: (channel: TvChannel) => void;
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  pinnedChannelIdSet: Set<string>;
  onTogglePinChannel: (channelId: string) => void;
}

export function TvChannelGrid({
  viewMode,
  displayedChannels,
  filteredChannelsCount,
  selectedTvChannel,
  isPlaying,
  safePage,
  totalPages,
  onSelectChannel,
  onPageChange,
  hasActiveFilters,
  onResetFilters,
  pinnedChannelIdSet,
  onTogglePinChannel,
}: TvChannelGridProps) {
  if (displayedChannels.length === 0) {
    return (
      <div className="rounded-2xl sm:rounded-3xl bg-zinc-900/50 p-6 sm:p-12 text-center text-zinc-400 space-y-3">
        <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto text-zinc-400">
          <Search className="w-6 h-6" />
        </div>
        <p className="text-sm font-semibold text-zinc-300">
          Không tìm thấy kênh truyền hình nào phù hợp với bộ lọc.
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-netflix-red hover:brightness-110 active:brightness-95 text-white text-xs font-bold transition shadow-md shadow-black/50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại bộ lọc</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {viewMode === "grid" ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2.5 sm:gap-3.5">
          {displayedChannels.map((ch) => {
            const isSelected = selectedTvChannel?.id === ch.id;
            const isPinned = pinnedChannelIdSet.has(ch.id);
            const { main, sub } = splitTvChannelTitle(ch.name);
            return (
              <div
                key={ch.id}
                tabIndex={0}
                onClick={() => onSelectChannel(ch)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectChannel(ch);
                  }
                }}
                className={`live-channel-card group relative rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 cursor-pointer transition-colors duration-200 flex flex-col items-center justify-between text-center focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none ${
                  isSelected
                    ? "live-channel-active"
                    : "bg-zinc-900/45 hover:bg-zinc-900/80"
                }`}
              >
                {/* HUY HIỆU GÓC TRÊN */}
                <div className="w-full flex items-center justify-between gap-1 mb-1 sm:mb-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePinChannel(ch.id);
                    }}
                    aria-label={isPinned ? `Bỏ ghim ${ch.name}` : `Ghim ${ch.name}`}
                    aria-pressed={isPinned}
                    className={`p-1 -m-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                      isPinned
                        ? "text-netflix-red hover:text-rose-400"
                        : "text-zinc-500 hover:text-white opacity-70 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                    }`}
                  >
                    <Pin className={`w-3.5 h-3.5 ${isPinned ? "fill-current" : ""}`} />
                  </button>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {isSelected && isPlaying && <PlayingEqualizer />}
                    <span
                      className={`px-1 sm:px-1.5 py-0.5 rounded text-[8px] sm:text-[9.5px] font-black uppercase ${
                        ch.quality.includes("FHD")
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-sky-500/15 text-sky-400"
                      }`}
                    >
                      {ch.quality.replace(" 1080p", "").replace(" 720p", "")}
                    </span>
                  </div>
                </div>

                {/* LOGO KÊNH */}
                <div className="live-channel-logo-container w-full h-11 sm:h-16 md:h-18 rounded-lg sm:rounded-xl bg-zinc-950/60 p-1.5 sm:p-2 flex items-center justify-center my-0.5 sm:my-1.5 shadow-inner overflow-hidden">
                  <TvChannelLogo logo={ch.logo} name={ch.name} />
                </div>

                {/* TÊN KÊNH + MÔ TẢ PHỤ */}
                <div className="w-full mt-1 sm:mt-1.5 min-w-0">
                  <h3
                    title={ch.name}
                    className="live-channel-title text-[11px] sm:text-xs md:text-[13px] font-bold text-white group-hover:text-white transition-colors truncate leading-[1.4] w-full"
                  >
                    {main}
                  </h3>
                  {sub ? (
                    <p className="text-[10px] sm:text-[11px] text-zinc-400 truncate leading-[1.35] mt-0.5">
                      {sub}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5">
          {displayedChannels.map((ch) => {
            const isSelected = selectedTvChannel?.id === ch.id;
            const isPinned = pinnedChannelIdSet.has(ch.id);
            const { main, sub } = splitTvChannelTitle(ch.name);
            return (
              <div
                key={ch.id}
                tabIndex={0}
                onClick={() => onSelectChannel(ch)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectChannel(ch);
                  }
                }}
                className={`group rounded-xl p-2 sm:p-2.5 cursor-pointer transition-colors flex items-center justify-between gap-2.5 sm:gap-3 live-channel-card focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none ${
                  isSelected
                    ? "live-channel-active"
                    : "bg-zinc-900/40 hover:bg-white/[0.06]"
                }`}
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="live-channel-logo-container w-11 h-8 sm:w-14 sm:h-10 rounded-lg sm:rounded-xl bg-zinc-950/60 p-1 flex items-center justify-center overflow-hidden flex-shrink-0">
                    <TvChannelLogo logo={ch.logo} name={ch.name} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h4
                        title={ch.name}
                        className="live-channel-title text-[11px] sm:text-xs font-bold text-white truncate leading-[1.4]"
                      >
                        {main}
                      </h4>
                      {isSelected && isPlaying && <PlayingEqualizer />}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-zinc-400 truncate leading-[1.35]">
                      <span>{sub || ch.category.replace("Kênh ", "")}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePinChannel(ch.id);
                    }}
                    aria-label={isPinned ? `Bỏ ghim ${ch.name}` : `Ghim ${ch.name}`}
                    aria-pressed={isPinned}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      isPinned
                        ? "text-netflix-red hover:text-rose-400"
                        : "text-zinc-500 hover:text-white opacity-70 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                    }`}
                  >
                    <Pin className={`w-3.5 h-3.5 ${isPinned ? "fill-current" : ""}`} />
                  </button>
                  <span
                    className={`text-[8.5px] sm:text-[9.5px] px-1.5 sm:px-2 py-0.5 rounded font-black uppercase ${
                      ch.quality.includes("FHD")
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-sky-500/15 text-sky-400"
                    }`}
                  >
                    {ch.quality.replace(" 1080p", "").replace(" 720p", "")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* THANH ĐIỀU HƯỚNG PHÂN TRANG THEO SỐ TRANG (NUMBERED PAGINATION) */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 pb-2 mt-6">
          <div className="text-xs text-zinc-400 text-center sm:text-left">
            Hiển thị <span className="text-white font-bold">{(safePage - 1) * TV_CHANNELS_PER_PAGE + 1}</span> -{" "}
            <span className="text-white font-bold">
              {Math.min(safePage * TV_CHANNELS_PER_PAGE, filteredChannelsCount)}
            </span>{" "}
            trên tổng số <span className="text-netflix-red font-bold">{filteredChannelsCount}</span> kênh
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 justify-center flex-nowrap">
            {/* Nút Trang Trước */}
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition shrink-0 ${
                safePage <= 1
                  ? "opacity-35 cursor-not-allowed bg-white/[0.02] text-zinc-500"
                  : "bg-zinc-900 hover:bg-zinc-800 text-white cursor-pointer shadow-sm active:scale-95"
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Trước</span>
            </button>

            {/* Các nút số trang */}
            <div className="flex items-center gap-1 shrink-0">
              {getPageNumbers(safePage, totalPages).map((p, idx) => {
                if (p === "...") {
                  return (
                    <span key={`dots-${idx}`} className="px-1 py-1 text-xs text-zinc-500 font-bold">
                      ...
                    </span>
                  );
                }
                const isCurrent = p === safePage;
                return (
                  <button
                    key={`page-${p}`}
                    type="button"
                    onClick={() => onPageChange(Number(p))}
                    className={`min-w-[30px] sm:min-w-[32px] h-7 sm:h-8 px-1.5 sm:px-2 rounded-xl text-[11px] sm:text-xs font-bold transition cursor-pointer shrink-0 ${
                      isCurrent
                        ? "bg-netflix-red text-white shadow-md shadow-black/50 font-black scale-105"
                        : "bg-zinc-900/90 text-zinc-300 hover:text-white hover:bg-zinc-800"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            {/* Nút Trang Sau */}
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition shrink-0 ${
                safePage >= totalPages
                  ? "opacity-35 cursor-not-allowed bg-white/[0.02] text-zinc-500"
                  : "bg-zinc-900 hover:bg-zinc-800 text-white cursor-pointer shadow-sm active:scale-95"
              }`}
            >
              <span>Sau</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

