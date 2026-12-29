"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  LayoutGrid,
} from "lucide-react";
import type { StreamServer } from "@/services/live/football/service";
import {
  getSourceQuality,
  parseServerDisplayLabel,
} from "@/services/live/shared/serverSelectionHelper";
import { toCanonicalSourceUrl } from "@/services/live/shared/streamUrlHelper";
import { Tooltip } from "@/components/ui/Tooltip";

export interface LiveServerSectionProps {
  availableServers: StreamServer[];
  currentServer: StreamServer | null;
  selectedServerIndex: number;
  copied: boolean;
  onCopyStream: () => void;
  onSelectServer: (server: StreamServer) => void;
}

/**
 * Renders the broadcast server list section in either expanded mobile/desktop grid view
 * or compact horizontal scrollable chip row with desktop navigation arrows.
 */
export function LiveServerSection({
  availableServers,
  currentServer,
  selectedServerIndex,
  copied,
  onCopyStream,
  onSelectServer,
}: LiveServerSectionProps) {
  const serverDisplayLabels = React.useMemo(() => {
    const rawLabels = availableServers.map((s, idx) =>
      parseServerDisplayLabel(s, idx),
    );
    const totalCounts = new Map<string, number>();
    for (const label of rawLabels) {
      totalCounts.set(label, (totalCounts.get(label) || 0) + 1);
    }
    const seenCounts = new Map<string, number>();
    return rawLabels.map((label) => {
      const total = totalCounts.get(label) || 0;
      if (total <= 1) return label;
      const next = (seenCounts.get(label) || 0) + 1;
      seenCounts.set(label, next);
      return `${label} #${next}`;
    });
  }, [availableServers]);

  const [isGridView, setIsGridView] = useState(true);
  const [showAllMobileServers, setShowAllMobileServers] = useState(false);
  const chipsContainerRef = useRef<HTMLDivElement | null>(null);
  const activeChipRef = useRef<HTMLButtonElement | null>(null);
  const [canScrollChipsLeft, setCanScrollChipsLeft] = useState(false);
  const [canScrollChipsRight, setCanScrollChipsRight] = useState(false);

  const checkChipsScroll = useCallback(() => {
    const el = chipsContainerRef.current;
    if (!el) return;
    setCanScrollChipsLeft(el.scrollLeft > 4);
    setCanScrollChipsRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  const handleScrollChipsBy = useCallback(
    (amount: number) => {
      if (!chipsContainerRef.current) return;
      chipsContainerRef.current.scrollBy({ left: amount, behavior: "smooth" });
      setTimeout(checkChipsScroll, 220);
    },
    [checkChipsScroll],
  );

  const handleChipsWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      const el = chipsContainerRef.current;
      if (!el) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        if (
          (e.deltaY < 0 && el.scrollLeft > 0) ||
          (e.deltaY > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
        ) {
          el.scrollLeft += e.deltaY;
          checkChipsScroll();
        }
      }
    },
    [checkChipsScroll],
  );

  useEffect(() => {
    checkChipsScroll();
    const el = chipsContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => checkChipsScroll());
    ro.observe(el);
    return () => ro.disconnect();
  }, [checkChipsScroll, isGridView, availableServers.length]);

  useEffect(() => {
    if (!isGridView && chipsContainerRef.current && activeChipRef.current) {
      const container = chipsContainerRef.current;
      const chip = activeChipRef.current;
      const targetScroll =
        chip.offsetLeft - container.offsetWidth / 2 + chip.offsetWidth / 2;
      container.scrollTo({
        left: Math.max(0, targetScroll),
        behavior: "smooth",
      });
      setTimeout(checkChipsScroll, 250);
    }
  }, [selectedServerIndex, isGridView, checkChipsScroll]);

  return (
    <section
      aria-label="Nguồn phát"
      className="keep-dark-cinema rounded-2xl bg-zinc-900/75 p-4 sm:p-5 shadow-lg shadow-black/40 space-y-3.5 w-full min-w-0"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2 min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-white tracking-tight">
            Nguồn phát
          </h3>
          <span className="text-xs font-medium text-zinc-500 tabular-nums">
            {availableServers.length}
          </span>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          {availableServers.length > 1 && (
            <button
              type="button"
              onClick={() => setIsGridView((prev) => !prev)}
              className="h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              aria-label={
                isGridView ? "Thu gọn dạng hàng" : "Mở rộng dạng lưới"
              }
            >
              {isGridView ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Dạng hàng</span>
                </>
              ) : (
                <>
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Dạng lưới</span>
                </>
              )}
            </button>
          )}

          {!isGridView && availableServers.length > 3 && (
            <div className="hidden sm:flex items-center gap-0.5 mr-0.5">
              <Tooltip content="Cuộn sang trái" side="top">
                <button
                  type="button"
                  onClick={() => handleScrollChipsBy(-260)}
                  disabled={!canScrollChipsLeft}
                  className="w-7 h-7 rounded-lg hover:bg-white/[0.06] disabled:opacity-25 disabled:hover:bg-transparent text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Cuộn sang trái"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </Tooltip>
              <Tooltip content="Cuộn sang phải" side="top">
                <button
                  type="button"
                  onClick={() => handleScrollChipsBy(260)}
                  disabled={!canScrollChipsRight}
                  className="w-7 h-7 rounded-lg hover:bg-white/[0.06] disabled:opacity-25 disabled:hover:bg-transparent text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Cuộn sang phải"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </Tooltip>
            </div>
          )}

          <button
            type="button"
            onClick={onCopyStream}
            aria-label="Sao chép link stream trực tiếp"
            className="h-8 px-2.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400 hidden sm:inline">
                  Đã chép
                </span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sao chép</span>
              </>
            )}
          </button>
        </div>
      </div>

      {availableServers.length === 0 ? (
        <div className="py-5 px-3 text-center rounded-xl bg-white/[0.03] text-zinc-400 text-xs flex flex-col items-center justify-center gap-2">
          <AlertCircle className="w-4 h-4 text-zinc-500" />
          <span>Không có nguồn phát khả dụng</span>
        </div>
      ) : isGridView ? (
        <div className="w-full min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 sm:gap-2 w-full min-w-0 sm:max-h-72 sm:overflow-y-auto scrollbar-thin">
            {availableServers.map((s, idx) => {
              const isSelected = currentServer?.url === s.url;
              const qualityBadge = getSourceQuality(s);
              const cleanName = serverDisplayLabels[idx] || parseServerDisplayLabel(s, idx);
              const isHiddenOnMobile =
                !showAllMobileServers && idx >= 6 && !isSelected;

              return (
                <button
                  key={`${toCanonicalSourceUrl(s.url) || "sv"}-${idx}`}
                  type="button"
                  onClick={() => onSelectServer(s)}
                  className={`px-3.5 py-2.5 rounded-xl text-xs transition-colors items-center justify-between gap-2.5 cursor-pointer text-left min-w-0 ${
                    isHiddenOnMobile ? "hidden sm:flex" : "flex"
                  } ${
                    isSelected
                      ? "bg-white/[0.12] text-white font-semibold ring-1 ring-inset ring-white/25"
                      : "bg-white/[0.04] text-zinc-300 font-medium hover:text-white hover:bg-white/[0.08]"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isSelected && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-netflix-red shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{cleanName}</span>
                  </div>

                  {qualityBadge && (
                    <span
                      className={`shrink-0 text-[10.5px] tracking-wide font-sans tabular-nums ${
                        qualityBadge === "FHD"
                          ? isSelected
                            ? "text-white font-semibold"
                            : "text-zinc-300 font-semibold"
                          : isSelected
                            ? "text-zinc-300 font-medium"
                            : "text-zinc-500 font-medium"
                      }`}
                    >
                      {qualityBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {availableServers.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllMobileServers((prev) => !prev)}
              className="sm:hidden w-full py-2.5 mt-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {showAllMobileServers ? (
                <>
                  <span>Thu gọn</span>
                  <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
                </>
              ) : (
                <>
                  <span>Xem thêm {availableServers.length - 6} nguồn</span>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                </>
              )}
            </button>
          )}
        </div>
      ) : (
        <div className="relative group/chips flex items-center w-full min-w-0">
          {canScrollChipsLeft && (
            <div className="absolute left-0 top-0 bottom-0 z-10 hidden sm:flex items-center pl-1 pr-8 bg-gradient-to-r from-zinc-900 via-zinc-900/95 to-transparent pointer-events-none">
              <Tooltip
                content="Cuộn sang trái"
                side="top"
                wrapperClassName="pointer-events-auto"
              >
                <button
                  type="button"
                  onClick={() => handleScrollChipsBy(-280)}
                  className="w-7 h-7 rounded-full bg-zinc-800/95 hover:bg-zinc-700 text-white shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
                  aria-label="Cuộn sang trái"
                >
                  <ChevronLeft className="w-4 h-4 text-zinc-200" />
                </button>
              </Tooltip>
            </div>
          )}

          <div
            ref={chipsContainerRef}
            onScroll={checkChipsScroll}
            onWheel={handleChipsWheel}
            className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0 touch-pan-x touch-pan-y scroll-smooth"
          >
            {availableServers.map((s, idx) => {
              const isSelected = currentServer?.url === s.url;
              const qualityBadge = getSourceQuality(s);
              const cleanName = serverDisplayLabels[idx] || parseServerDisplayLabel(s, idx);

              return (
                <button
                  key={`${toCanonicalSourceUrl(s.url) || "sv"}-${idx}`}
                  ref={isSelected ? activeChipRef : null}
                  type="button"
                  onClick={() => onSelectServer(s)}
                  className={`px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition-colors flex items-center gap-2 cursor-pointer ${
                    isSelected
                      ? "bg-white/[0.12] text-white font-semibold ring-1 ring-inset ring-white/25"
                      : "bg-white/[0.04] text-zinc-300 font-medium hover:text-white hover:bg-white/[0.08]"
                  }`}
                >
                  {isSelected && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-netflix-red shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{cleanName}</span>
                  {qualityBadge && (
                    <span
                      className={`text-[10.5px] tracking-wide font-sans tabular-nums ${
                        qualityBadge === "FHD"
                          ? isSelected
                            ? "text-white font-semibold"
                            : "text-zinc-300 font-semibold"
                          : isSelected
                            ? "text-zinc-300 font-medium"
                            : "text-zinc-500 font-medium"
                      }`}
                    >
                      {qualityBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {canScrollChipsRight && (
            <div className="absolute right-0 top-0 bottom-0 z-10 hidden sm:flex items-center pr-1 pl-8 bg-gradient-to-l from-zinc-900 via-zinc-900/90 to-transparent pointer-events-none">
              <Tooltip
                content="Cuộn sang phải"
                side="top"
                wrapperClassName="pointer-events-auto"
              >
                <button
                  type="button"
                  onClick={() => handleScrollChipsBy(280)}
                  className="w-7 h-7 rounded-full bg-zinc-800/95 hover:bg-zinc-700 text-white shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
                  aria-label="Cuộn sang phải"
                >
                  <ChevronRight className="w-4 h-4 text-zinc-200" />
                </button>
              </Tooltip>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

