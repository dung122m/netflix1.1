"use client";

import React, { type RefObject } from "react";
import { AlertCircle, Check, RotateCcw, X } from "lucide-react";
import type { StreamServer } from "@/services/live/football/service";
import {
  getSourceQuality,
  parseServerDisplayLabel,
} from "@/services/live/shared/serverSelectionHelper";
import { toCanonicalSourceUrl } from "@/services/live/shared/streamUrlHelper";
import { PlayingEqualizer } from "./PlayingEqualizer";
import { Tooltip } from "@/components/ui/Tooltip";

export interface LiveSourceDrawerProps {
  serversCount: number;
  sortedAvailableServers: StreamServer[];
  currentServer: StreamServer | null;
  isRailVisible: boolean;
  useMobilePortal: boolean;
  title: string;
  isPlaying: boolean;
  isLoading: boolean;
  hasError: boolean;
  drawerListRef: RefObject<HTMLDivElement | null>;
  activeOptionRef: RefObject<HTMLButtonElement | null>;
  onCloseRail: () => void;
  onRetry: () => void;
  onSelectServer: (server: StreamServer, displayLabel: string, quality: string) => void;
}

/**
 * Slide-over / bottom-sheet drawer for switching live football broadcast servers.
 */
export function LiveSourceDrawer({
  serversCount,
  sortedAvailableServers,
  currentServer,
  isRailVisible,
  useMobilePortal,
  title,
  isPlaying,
  isLoading,
  hasError,
  drawerListRef,
  activeOptionRef,
  onCloseRail,
  onRetry,
  onSelectServer,
}: LiveSourceDrawerProps) {
  if (serversCount === 0) return null;

  return (
    <>
      {/* BACKDROP KHI MỞ DRAWER CHỌN NGUỒN PHÁT TRÊN MOBILE & DESKTOP */}
      <div
        className={`${
          useMobilePortal
            ? "fixed inset-0 z-[100000] bg-black/80"
            : "fixed inset-0 sm:absolute sm:inset-0 z-[100000] sm:z-40 bg-black/75 sm:bg-black/40"
        } backdrop-blur-sm transition-all duration-300 ${
          isRailVisible
            ? "opacity-100 pointer-events-auto visible"
            : "opacity-0 pointer-events-none invisible"
        }`}
        onClick={(e) => {
          e.stopPropagation();
          onCloseRail();
        }}
      />

      {/* DRAWER / BOTTOM SHEET CHỌN NGUỒN PHÁT CỦA TRẬN ĐANG XEM */}
      <aside
        className={`${
          useMobilePortal
            ? "fixed inset-x-0 bottom-0 z-[100001] w-full max-h-[85dvh] rounded-t-3xl bg-zinc-950/98 p-4 pb-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+1rem))] shadow-2xl backdrop-blur-2xl"
            : "fixed inset-x-0 bottom-0 sm:absolute sm:inset-y-0 sm:right-0 sm:left-auto z-[100001] sm:z-50 w-full sm:w-[360px] max-h-[85dvh] sm:max-h-full rounded-t-3xl sm:rounded-none bg-zinc-950/98 sm:bg-zinc-950/95 p-4 pb-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+1rem))] sm:pb-4 shadow-2xl backdrop-blur-2xl"
        } transition-all duration-300 flex flex-col ${
          isRailVisible
            ? "translate-y-0 sm:translate-x-0 opacity-100 pointer-events-auto visible"
            : "translate-y-full sm:translate-y-0 sm:translate-x-full opacity-0 pointer-events-none invisible"
        }`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-white/30 rounded-full mx-auto mb-3 sm:hidden flex-shrink-0" />

        <div className="mb-3 flex items-start justify-between gap-3 pb-3 border-b border-white/[0.06] flex-shrink-0">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm sm:text-[15px] font-semibold text-white leading-snug">
              {title}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
              Nguồn phát · {sortedAvailableServers.length}
            </p>
          </div>
          <Tooltip content="Đóng danh sách nguồn phát" side="left">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCloseRail();
              }}
              className="rounded-full w-8 h-8 text-zinc-400 hover:text-white hover:bg-white/[0.08] active:scale-95 transition-colors flex-shrink-0 cursor-pointer flex items-center justify-center"
              aria-label="Đóng danh sách nguồn phát"
            >
              <X className="h-4 w-4" />
            </button>
          </Tooltip>
        </div>

        <div
          ref={drawerListRef}
          className="flex-1 overflow-y-auto space-y-0.5 pr-0.5 scrollbar-thin overscroll-contain"
        >
          {sortedAvailableServers.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-xl bg-white/[0.03] text-zinc-300 text-xs flex flex-col items-center justify-center gap-3">
              <AlertCircle className="w-5 h-5 text-zinc-400" />
              <span>Tất cả nguồn phát đang gặp sự cố hoặc gián đoạn tín hiệu.</span>
              <button
                type="button"
                onClick={onRetry}
                className="px-4 py-2 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 font-semibold transition-colors flex items-center gap-2 cursor-pointer text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Thử kết nối lại</span>
              </button>
            </div>
          ) : (
            sortedAvailableServers.map((s, idx) => {
              const isSelected =
                toCanonicalSourceUrl(currentServer?.url) ===
                toCanonicalSourceUrl(s.url);
              const quality = getSourceQuality(s);
              const displayLabel = parseServerDisplayLabel(s, idx);

              return (
                <button
                  key={`${toCanonicalSourceUrl(s.url) || "srv"}-${idx}`}
                  type="button"
                  onClick={() => onSelectServer(s, displayLabel, quality || "")}
                  ref={isSelected ? activeOptionRef : undefined}
                  className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors flex items-center justify-between gap-3 cursor-pointer min-h-[42px] touch-manipulation ${
                    isSelected
                      ? "bg-white/[0.11] text-white font-semibold"
                      : "bg-transparent text-zinc-300 font-medium hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <span className="truncate text-xs sm:text-[13px] flex-1 min-w-0">
                    {displayLabel}
                  </span>

                  <div className="shrink-0 flex items-center gap-2.5">
                    {quality && (
                      <span
                        className={`text-[11px] font-sans tabular-nums tracking-wide ${
                          quality === "FHD"
                            ? isSelected
                              ? "text-white font-semibold"
                              : "text-zinc-300 font-semibold"
                            : isSelected
                              ? "text-zinc-300 font-medium"
                              : "text-zinc-500 font-medium"
                        }`}
                      >
                        {quality}
                      </span>
                    )}

                    {isSelected && (
                      <div className="w-4 flex items-center justify-center">
                        {isPlaying && !isLoading && !hasError ? (
                          <PlayingEqualizer className="!px-0 h-3" barColor="bg-netflix-red" />
                        ) : (
                          <Check className="w-4 h-4 text-white" />
                        )}
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="pt-2.5 mt-2 flex-shrink-0 sm:hidden">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCloseRail();
            }}
            className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 active:scale-[0.99] text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation shadow-md"
          >
            <X className="w-3.5 h-3.5" />
            <span>Đóng danh sách</span>
          </button>
        </div>
      </aside>
    </>
  );
}
