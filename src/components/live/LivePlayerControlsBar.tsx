"use client";

import React, { useRef, useState, useEffect, useCallback, type RefObject } from "react";
import {
  YouTubePlayIcon,
  YouTubePauseIcon,
  YouTubeVolumeHighIcon,
  YouTubeVolumeLowIcon,
  YouTubeVolumeMuteIcon,
  YouTubeFullscreenIcon,
  YouTubeExitFullscreenIcon,
  YouTubeMiniplayerIcon,
} from "@/components/player/PlayerNativeControls";
import { Tooltip } from "@/components/ui/Tooltip";
import { ChannelSourceSwitcher } from "./ChannelSourceSwitcher";
import { LiveShortcutPopover } from "./LiveShortcutPopover";

export const LIVE_CONTROLS_BOTTOM_BAR_CLASS =
  "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 via-black/20 to-transparent px-2.5 py-2 sm:px-4 sm:py-2.5 pt-4 sm:pt-6 z-30 transition-opacity duration-300 text-white select-none";

export interface LiveStatusPillProps {
  isAtLiveEdge: boolean;
  liveLatency?: number;
  onGoToLiveEdge: () => void;
}

export interface LiveEdgeProgressBarProps {
  isAtLiveEdge: boolean;
  videoRef?: RefObject<HTMLVideoElement | null>;
  onSeekToTime?: (targetSec: number) => void;
  onGoToLiveEdge?: () => void;
  onResetControlsTimeout?: () => void;
}

interface LiveBarRange {
  windowStart: number;
  liveEdge: number;
  windowSec: number;
  progressPct: number;
}

function readLiveBarRange(v: HTMLVideoElement | null, isAtLiveEdge: boolean): LiveBarRange {
  if (!v) {
    return { windowStart: 0, liveEdge: 0, windowSec: 0, progressPct: 100 };
  }
  const hasSeekable = Boolean(v.seekable && v.seekable.length > 0);
  const hasBuffered = Boolean(v.buffered && v.buffered.length > 0);
  const sStart = hasSeekable ? v.seekable.start(0) : null;
  const sEnd = hasSeekable ? v.seekable.end(v.seekable.length - 1) : null;
  const bStart = hasBuffered ? v.buffered.start(0) : null;
  const bEnd = hasBuffered ? v.buffered.end(v.buffered.length - 1) : null;

  const windowStart =
    sStart !== null && bStart !== null
      ? Math.min(sStart, bStart)
      : sStart ?? bStart ?? 0;
  const liveEdge =
    sEnd !== null && bEnd !== null
      ? Math.max(sEnd, bEnd)
      : sEnd ?? bEnd ?? (Number.isFinite(v.duration) ? v.duration : v.currentTime);
  const windowSec = Math.max(0, liveEdge - windowStart);

  if (windowSec < 3 || isAtLiveEdge) {
    return { windowStart, liveEdge, windowSec, progressPct: 100 };
  }
  const ratio = Math.max(0, Math.min(1, (v.currentTime - windowStart) / windowSec));
  return {
    windowStart,
    liveEdge,
    windowSec,
    progressPct: +(ratio * 100).toFixed(2),
  };
}

function formatLiveOffsetBadge(secondsBehind: number): string {
  const s = Math.max(0, Math.round(secondsBehind));
  if (s <= 2) return "Trực tiếp";
  const mins = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, "0");
  return `-${mins}:${rem}`;
}

/**
 * Interactive YouTube-style red live scrubber bar placed at the top of the bottom controls bar.
 * Allows clicking or dragging within the buffered/DVR live window and clicking the right end to jump live.
 */
export function LiveEdgeProgressBar({
  isAtLiveEdge,
  videoRef,
  onSeekToTime,
  onGoToLiveEdge,
  onResetControlsTimeout,
}: LiveEdgeProgressBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [barRange, setBarRange] = useState<LiveBarRange>({
    windowStart: 0,
    liveEdge: 0,
    windowSec: 0,
    progressPct: 100,
  });
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const syncBarRange = useCallback(() => {
    setBarRange(readLiveBarRange(videoRef?.current ?? null, isAtLiveEdge));
  }, [videoRef, isAtLiveEdge]);

  useEffect(() => {
    const v = videoRef?.current;
    if (!v) return;
    const raf = requestAnimationFrame(syncBarRange);
    v.addEventListener("timeupdate", syncBarRange);
    v.addEventListener("seeked", syncBarRange);
    v.addEventListener("progress", syncBarRange);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener("timeupdate", syncBarRange);
      v.removeEventListener("seeked", syncBarRange);
      v.removeEventListener("progress", syncBarRange);
    };
  }, [videoRef, syncBarRange]);

  const computeRatio = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 1;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 1;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const seekByRatio = (ratio: number) => {
    const latest = readLiveBarRange(videoRef?.current ?? null, false);
    if (ratio >= 0.96 || latest.windowSec < 3) {
      onGoToLiveEdge?.();
    } else if (onSeekToTime) {
      const targetSec = latest.windowStart + ratio * latest.windowSec;
      onSeekToTime(targetSec);
    }
    onResetControlsTimeout?.();
  };

  const activePct =
    isDragging && hoverRatio !== null
      ? +(hoverRatio * 100).toFixed(2)
      : isAtLiveEdge
        ? 100
        : barRange.progressPct;
  const hoverLabel =
    hoverRatio !== null
      ? barRange.windowSec < 3 || hoverRatio >= 0.96
        ? "Trực tiếp"
        : formatLiveOffsetBadge((1 - hoverRatio) * barRange.windowSec)
      : null;

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Thanh tiến trình trực tiếp"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(activePct)}
      tabIndex={0}
      data-player-control="true"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const ratio = computeRatio(e.clientX);
        setIsDragging(true);
        setHoverRatio(ratio);
        seekByRatio(ratio);
      }}
      onPointerMove={(e) => {
        const ratio = computeRatio(e.clientX);
        setHoverRatio(ratio);
        if (isDragging) {
          seekByRatio(ratio);
        }
      }}
      onPointerUp={(e) => {
        if (isDragging) {
          setIsDragging(false);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {}
        }
      }}
      onPointerCancel={() => {
        setIsDragging(false);
        setHoverRatio(null);
      }}
      onPointerLeave={() => {
        if (!isDragging) setHoverRatio(null);
      }}
      className="relative w-full h-4 -mt-1.5 mb-1 flex items-center cursor-pointer group/livebar select-none touch-none"
    >
      {/* Floating Hover Offset Pill (Giống YouTube Live) */}
      {hoverRatio !== null && hoverLabel && (
        <div
          style={{ left: `${Math.max(4, Math.min(96, hoverRatio * 100))}%` }}
          className="pointer-events-none absolute bottom-full mb-2.5 -translate-x-1/2 px-3 py-1 rounded-full bg-zinc-900/40 backdrop-blur-md text-white text-xs sm:text-[13px] font-sans font-medium tabular-nums whitespace-nowrap shadow-[0_2px_12px_rgba(0,0,0,0.22)]"
        >
          {hoverLabel}
        </div>
      )}

      {/* Visual Track */}
      <div className="relative w-full h-[3px] group-hover/livebar:h-[5px] transition-[height] duration-150 rounded-full bg-white/30 flex items-center">
        {hoverRatio !== null && !isDragging && (
          <div
            style={{ width: `${+(hoverRatio * 100).toFixed(2)}%` }}
            className="absolute inset-y-0 left-0 rounded-full bg-white/35 pointer-events-none"
          />
        )}
        <div
          style={{ width: `${activePct}%` }}
          className="relative h-full rounded-full bg-netflix-red transition-[width] duration-75"
        >
          <span
            className={`absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 rounded-full bg-netflix-red shadow-sm transition-all duration-150 ${
              isDragging
                ? "w-3.5 h-3.5"
                : "w-2.5 h-2.5 group-hover/livebar:w-3.5 group-hover/livebar:h-3.5"
            }`}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Inline translucent "• Trực tiếp" pill placed beside the volume control,
 * matching YouTube Live UI and clicking to sync back to the live edge.
 */
export function LiveStatusPill({
  isAtLiveEdge,
  liveLatency = 0,
  onGoToLiveEdge,
}: LiveStatusPillProps) {
  const tooltipText = isAtLiveEdge
    ? "Đang phát trực tiếp (Bấm để đồng bộ)"
    : liveLatency > 0
      ? `Đang trễ ~${liveLatency}s so với trực tiếp. Bấm để quay về trực tiếp`
      : "Bấm để quay về phát trực tiếp";

  return (
    <Tooltip content={tooltipText} side="top" offset="player">
      <button
        type="button"
        data-player-control="true"
        onClick={(e) => {
          e.stopPropagation();
          onGoToLiveEdge();
        }}
        aria-label={tooltipText}
        className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 rounded-full bg-zinc-900/40 hover:bg-zinc-900/55 backdrop-blur-md active:scale-95 text-white text-xs sm:text-[13px] font-medium leading-none transition cursor-pointer shrink-0 select-none outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation sm:ml-1"
      >
        <span
          className={`inline-block w-2 h-2 rounded-full shrink-0 transition-colors ${
            isAtLiveEdge ? "bg-netflix-red" : "bg-zinc-400"
          }`}
        />
        <span className="whitespace-nowrap">Trực tiếp</span>
      </button>
    </Tooltip>
  );
}

export interface LivePlayerControlsBarProps {
  showControls: boolean;
  isLoading: boolean;
  hasError: boolean;
  isPlaying: boolean;
  isAtLiveEdge: boolean;
  liveLatency?: number;
  videoRef?: RefObject<HTMLVideoElement | null>;
  isMuted: boolean;
  volume: number;
  isFullscreen: boolean;
  isPip: boolean;
  serversCount: number;
  availableServersCount: number;
  currentServerName: string;
  currentAvailableIndex: number;
  isRailVisible: boolean;
  onTogglePlay: () => void;
  onSeekToTime?: (targetSec: number) => void;
  onGoToLiveEdge: () => void;
  onResetControlsTimeout: () => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onSwitchServer: (direction: "next" | "prev") => void;
  onToggleRail: () => void;
  onTogglePip: () => void;
  onToggleFullscreen: () => void;
}

/**
 * Renders the mobile centered Play/Pause trigger and bottom transport bar
 * for LivePlayer.
 */
export function LivePlayerControlsBar({
  showControls,
  isLoading,
  hasError,
  isPlaying,
  isAtLiveEdge,
  liveLatency = 0,
  videoRef,
  isMuted,
  volume,
  isFullscreen,
  isPip,
  serversCount,
  availableServersCount,
  currentServerName,
  currentAvailableIndex,
  isRailVisible,
  onTogglePlay,
  onSeekToTime,
  onGoToLiveEdge,
  onResetControlsTimeout,
  onToggleMute,
  onVolumeChange,
  onSwitchServer,
  onToggleRail,
  onTogglePip,
  onToggleFullscreen,
}: LivePlayerControlsBarProps) {
  const [hasTouch, setHasTouch] = React.useState(false);
  React.useEffect(() => {
    const checkTouch = () => {
      const isMobileUA =
        typeof navigator !== "undefined" &&
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          navigator.userAgent,
        );
      const isTouch =
        isMobileUA ||
        (typeof window !== "undefined" &&
          window.matchMedia &&
          window.matchMedia("(pointer: coarse)").matches) ||
        (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0) ||
        (typeof window !== "undefined" && "ontouchstart" in window);
      setHasTouch(Boolean(isTouch));
    };
    checkTouch();
  }, []);

  return (
    <>
      {/* 2. CENTER PLAYBACK CONTROLS (CHỈ HIỆN TRÊN MOBILE; FADE ĐỒNG BỘ 300MS CÙNG THANH DƯỚI) */}
      <div
        className={`sm:hidden absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center z-20 transition-opacity duration-300 ${
          showControls && !isLoading && !hasError
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <button
          type="button"
          data-player-control="true"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePlay();
            onResetControlsTimeout();
          }}
          aria-label={isPlaying ? "Tạm dừng" : "Phát"}
          className="w-14 h-14 min-[380px]:w-16 min-[380px]:h-16 rounded-full bg-black/45 hover:bg-black/65 active:scale-90 text-white flex items-center justify-center shadow-xl backdrop-blur-md transition-all duration-150 cursor-pointer outline-none touch-manipulation"
        >
          <span
            key={isPlaying ? "mobile-playing" : "mobile-paused"}
            className="flex items-center justify-center animate-in zoom-in-75 fade-in duration-150"
          >
            {isPlaying ? (
              <YouTubePauseIcon className="w-7 h-7 sm:w-8 sm:h-8" />
            ) : (
              <YouTubePlayIcon className="w-7 h-7 sm:w-8 sm:h-8 ml-0.5" />
            )}
          </span>
        </button>
      </div>

      {/* CONTROLS OVERLAY BOTTOM BAR */}
      <div
        data-live-controls
        onClick={(e) => e.stopPropagation()}
        className={`${LIVE_CONTROLS_BOTTOM_BAR_CLASS} ${
          showControls
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
        style={{
          paddingBottom: isFullscreen
            ? "max(0.75rem, env(safe-area-inset-bottom, 0.75rem))"
            : undefined,
          paddingLeft: isFullscreen
            ? "max(0.75rem, env(safe-area-inset-left, 0.75rem))"
            : undefined,
          paddingRight: isFullscreen
            ? "max(0.75rem, env(safe-area-inset-right, 0.75rem))"
            : undefined,
        }}
      >
        <LiveEdgeProgressBar
          isAtLiveEdge={isAtLiveEdge}
          videoRef={videoRef}
          onSeekToTime={onSeekToTime}
          onGoToLiveEdge={onGoToLiveEdge}
          onResetControlsTimeout={onResetControlsTimeout}
        />
        <div className="flex items-center justify-between gap-1 sm:gap-2 text-white">
          {/* CỤM TRÁI: PLAY/PAUSE + ÂM LƯỢNG + TRẠNG THÁI LIVE */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
            <Tooltip content={isPlaying ? "Tạm dừng" : "Phát"} shortcut="Space" side="top" offset="player">
              <button
                type="button"
                data-player-control="true"
                onClick={onTogglePlay}
                aria-label={isPlaying ? "Tạm dừng" : "Phát"}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-zinc-900/40 sm:bg-transparent hover:bg-white/15 backdrop-blur-sm sm:backdrop-blur-none active:scale-90 text-white flex items-center justify-center transition cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
              >
                <span
                  key={isPlaying ? "bar-playing" : "bar-paused"}
                  className="flex items-center justify-center animate-in zoom-in-75 fade-in duration-150"
                >
                  {isPlaying ? (
                    <YouTubePauseIcon className="w-4 h-4 sm:w-6 sm:h-6" />
                  ) : (
                    <YouTubePlayIcon className="w-4 h-4 sm:w-6 sm:h-6 ml-0.5" />
                  )}
                </span>
              </button>
            </Tooltip>

            {/* CỤM ÂM LƯỢNG (Mobile: chỉ nút Mute gọn; Desktop: có thanh trượt hover) */}
            {hasTouch ? (
              <button
                type="button"
                data-player-control="true"
                onClick={onToggleMute}
                aria-label={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
                className="w-8 h-8 rounded-full bg-zinc-900/40 hover:bg-white/15 backdrop-blur-sm active:scale-90 flex items-center justify-center text-white transition cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
              >
                {isMuted || volume === 0 ? (
                  <YouTubeVolumeMuteIcon className="w-4 h-4 text-netflix-red" />
                ) : volume < 0.5 ? (
                  <YouTubeVolumeLowIcon className="w-4 h-4 text-white" />
                ) : (
                  <YouTubeVolumeHighIcon className="w-4 h-4 text-white" />
                )}
              </button>
            ) : (
              <div className="flex items-center group/vol shrink-0">
                <Tooltip content={isMuted ? "Bật âm thanh" : "Tắt âm thanh"} shortcut="M" side="top" offset="player">
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={onToggleMute}
                    aria-label={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
                    className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-zinc-900/40 sm:bg-transparent hover:bg-white/15 backdrop-blur-sm sm:backdrop-blur-none active:scale-90 text-white/90 hover:text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
                  >
                    {isMuted || volume === 0 ? (
                      <YouTubeVolumeMuteIcon className="w-4 h-4 sm:w-5 sm:h-5 text-netflix-red" />
                    ) : volume < 0.5 ? (
                      <YouTubeVolumeLowIcon className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                    ) : (
                      <YouTubeVolumeHighIcon className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                    )}
                  </button>
                </Tooltip>

                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  aria-label="Âm lượng"
                  style={{
                    accentColor: "#ffffff",
                    background: `linear-gradient(to right, #ffffff ${isMuted ? 0 : Math.round(volume * 100)}%, rgba(255, 255, 255, 0.25) ${isMuted ? 0 : Math.round(volume * 100)}%)`,
                  }}
                  className="w-0 opacity-0 group-hover/vol:w-16 sm:group-hover/vol:w-20 md:group-hover/vol:w-24 group-hover/vol:opacity-100 group-focus-within/vol:w-16 sm:group-focus-within/vol:w-20 md:group-focus-within/vol:w-24 group-focus-within/vol:opacity-100 transition-all duration-200 ease-out accent-white h-1 rounded-full cursor-pointer hidden sm:inline-block outline-none"
                />
              </div>
            )}

            <LiveStatusPill
              isAtLiveEdge={isAtLiveEdge}
              liveLatency={liveLatency}
              onGoToLiveEdge={onGoToLiveEdge}
            />
          </div>

          {/* CỤM PHẢI */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink">
            {serversCount > 0 && (
              <ChannelSourceSwitcher
                type="source"
                currentName={currentServerName}
                currentIndex={currentAvailableIndex}
                totalCount={availableServersCount || serversCount}
                onPrevious={() => onSwitchServer("prev")}
                onNext={() => onSwitchServer("next")}
                onOpenList={onToggleRail}
                isListOpen={isRailVisible}
                disabled={availableServersCount <= 1}
              />
            )}

            <LiveShortcutPopover mode="football" />

            {!hasTouch && (
              <Tooltip content="Xem thu nhỏ góc màn hình (PiP)" shortcut="I" side="top" offset="player">
                <button
                  type="button"
                  data-player-control="true"
                  onClick={onTogglePip}
                  aria-label="Xem thu nhỏ góc màn hình"
                  className={`w-9 h-9 sm:w-10 sm:h-10 hidden sm:flex rounded-full items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                    isPip
                      ? "bg-netflix-red text-white"
                      : "text-zinc-300 hover:text-white hover:bg-white/15"
                  }`}
                >
                  <YouTubeMiniplayerIcon className="w-5 h-5" />
                </button>
              </Tooltip>
            )}

            <Tooltip content={isFullscreen ? "Thu nhỏ" : "Toàn màn hình"} shortcut="F" side="top" align="end" offset="player">
              <button
                type="button"
                data-player-control="true"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? "Thu nhỏ" : "Toàn màn hình"}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-zinc-900/40 sm:bg-transparent hover:bg-white/15 backdrop-blur-sm sm:backdrop-blur-none active:scale-90 text-white flex items-center justify-center transition cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
              >
                {isFullscreen ? (
                  <YouTubeExitFullscreenIcon className="w-4 h-4 sm:w-6 sm:h-6" />
                ) : (
                  <YouTubeFullscreenIcon className="w-4 h-4 sm:w-6 sm:h-6" />
                )}
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
    </>
  );
}

