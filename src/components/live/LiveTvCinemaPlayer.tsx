"use client";

import React, { type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  Tv,
  RefreshCw,
  Copy,
  Check,
  AlertCircle,
} from "lucide-react";
import {
  LIVE_CONTROLS_BOTTOM_BAR_CLASS,
  LiveEdgeProgressBar,
  LiveStatusPill,
} from "./LivePlayerControlsBar";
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
import type { TvChannel } from "@/services/live/tv/service";
import type { VolumeOsdState } from "./hooks/useMediaVolume";
import { PlayingEqualizer } from "./PlayingEqualizer";
import { LiveShortcutPopover } from "./LiveShortcutPopover";
import { Tooltip } from "@/components/ui/Tooltip";
import { ChannelSourceSwitcher } from "./ChannelSourceSwitcher";
import { TvChannelLogo, splitTvChannelTitle } from "./TvChannelLogo";
import { LiveSeekOverlay, type LiveActionFeedback } from "./LiveSeekOverlay";
import { useLiveStageClick } from "./hooks/useControlsAutoHide";

export interface LiveTvCinemaPlayerProps {
  selectedTvChannel: TvChannel;
  channels: TvChannel[];
  filteredChannels: TvChannel[];
  playerRef: RefObject<HTMLDivElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
  isLoading: boolean;
  hasError: boolean;
  errorMessage: string;
  isAtLiveEdge: boolean;
  liveLatency: number;
  showControls: boolean;
  setShowControls: (show: boolean) => void;
  resetControlsTimeout: () => void;
  hideControlsImmediately?: () => void;
  showChannelRail: boolean;
  onToggleChannelRail: () => void;
  copied: boolean;
  onCopy: () => void;
  isMuted: boolean;
  volume: number;
  volumeOsd: VolumeOsdState | null;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onUnmuteSound: () => void;
  onSyncVideoVolume: (video: HTMLVideoElement) => void;
  isFullscreen: boolean;
  isPip: boolean;
  onToggleFullscreen: () => void;
  onTogglePip: () => void;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onSeekToTime?: (targetSec: number) => void;
  onGoToLiveEdge: () => void;
  onSwitchChannel: (direction: "next" | "prev") => void;
  onRetry: () => void;
  onSetIsPlaying: (playing: boolean) => void;
  actionFeedback: LiveActionFeedback | null;
  useMobilePortal: boolean;
  channelDrawerMarkup: ReactNode;
}

/**
 * Renders the Live TV cinema header bar, video viewport container,
 * live-edge indicator, seek/play feedback overlay, and playback controls bar.
 */
export function LiveTvCinemaPlayer({
  selectedTvChannel,
  channels,
  filteredChannels,
  playerRef,
  containerRef,
  videoRef,
  isPlaying,
  isLoading,
  hasError,
  errorMessage,
  isAtLiveEdge,
  liveLatency,
  showControls,
  setShowControls,
  resetControlsTimeout,
  hideControlsImmediately,
  showChannelRail,
  onToggleChannelRail,
  copied,
  onCopy,
  isMuted,
  volume,
  volumeOsd: _volumeOsd,
  onVolumeChange,
  onToggleMute,
  onUnmuteSound: _onUnmuteSound,
  onSyncVideoVolume,
  isFullscreen,
  isPip,
  onToggleFullscreen,
  onTogglePip,
  onTogglePlay,
  onSeek,
  onSeekToTime,
  onGoToLiveEdge,
  onSwitchChannel,
  onRetry,
  onSetIsPlaying,
  actionFeedback,
  useMobilePortal,
  channelDrawerMarkup,
}: LiveTvCinemaPlayerProps) {
  const activeChannelList =
    filteredChannels.length > 0 ? filteredChannels : channels;
  const activeChannelIndex = activeChannelList.findIndex(
    (c) =>
      c.id === selectedTvChannel.id ||
      c.name.toLowerCase() === selectedTvChannel.name.toLowerCase(),
  );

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

  const hideControlsFallback = React.useCallback(() => {
    if (hideControlsImmediately) {
      hideControlsImmediately();
    } else {
      setShowControls(false);
    }
  }, [hideControlsImmediately, setShowControls]);

  const { handleStageClick, handleStageDoubleClick } = useLiveStageClick({
    isPlaying,
    isLoading,
    hasError,
    isMobile: hasTouch,
    showControls,
    setShowControls,
    resetControlsTimeout,
    hideControlsImmediately: hideControlsFallback,
    onTogglePlay,
    onToggleFullscreen,
    onSeek,
  });

  const headerTitle = splitTvChannelTitle(selectedTvChannel.name);
  const metaParts = [
    headerTitle.sub,
    selectedTvChannel.category,
    selectedTvChannel.quality,
  ].filter(Boolean);

  return (
    <div ref={playerRef} className="scroll-mt-20 space-y-2.5 w-full min-w-0">
      {/* KHUNG PHÁT VIDEO PLAYER (TỶ LỆ 16:9 CHUẨN CÂN ĐỐI VỚI CỘT PHẢI) */}
      <div
        ref={containerRef}
        tabIndex={0}
        onMouseMove={(e) => {
          if (hasTouch) return;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const native = e.nativeEvent as any;
          if (
            native?.pointerType === "touch" ||
            native?.sourceCapabilities?.firesTouchEvents
          ) {
            return;
          }
          resetControlsTimeout();
        }}
        onMouseLeave={() => {
          if (hasTouch || showChannelRail) return;
          const isPaused = videoRef.current ? videoRef.current.paused : !isPlaying;
          if (!isPaused) {
            if (hideControlsImmediately) {
              hideControlsImmediately();
            } else {
              setShowControls(false);
            }
          }
        }}
        onFocus={() => {
          setShowControls(true);
          resetControlsTimeout();
        }}
        onClick={handleStageClick}
        onDoubleClick={handleStageDoubleClick}
        className={`relative w-full bg-black transition-[border-radius,box-shadow] duration-200 group select-none outline-none focus:outline-none focus-visible:outline-none contain-paint isolate ${isFullscreen
          ? "fixed inset-0 z-50 w-full h-full max-w-none max-h-none rounded-none aspect-auto shadow-none p-0 m-0 overflow-hidden flex flex-col justify-center"
          : "aspect-video rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl"
          } ${isFullscreen && isPlaying && !showControls ? "cursor-none" : "cursor-pointer"}`}
      >
        <video
          ref={videoRef}
          className="w-full h-full object-contain pointer-events-none"
          playsInline
          onPlay={() => onSetIsPlaying(true)}
          onPause={() => onSetIsPlaying(false)}
          onVolumeChange={(e) => onSyncVideoVolume(e.currentTarget)}
        />

        {/* DRAWER DANH SÁCH KÊNH TRUYỀN HÌNH (DESKTOP HOẶC FULLSCREEN) */}
        {!useMobilePortal && channelDrawerMarkup}

        {/* ACTION FEEDBACK OVERLAY (PLAY, PAUSE, CHANNEL SWITCH & CINEMA SEEK HUD) */}
        <LiveSeekOverlay
          actionFeedback={actionFeedback}
          showControls={showControls}
        />

        {/* LOADING SPINNER - CINEMA STYLE TINH TẾ */}
        {isLoading && !hasError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm z-20 pointer-events-none animate-in fade-in duration-150">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 border-white/20 border-t-netflix-red animate-spin mb-3 shadow-lg" />
            <p className="text-xs sm:text-sm font-medium text-zinc-300 tracking-wide">
              Đang kết nối tín hiệu...
            </p>
          </div>
        )}

        {/* THÔNG BÁO LỖI KHI MẤT TÍN HIỆU */}
        {hasError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/95 p-4 sm:p-6 text-center z-20"
          >
            <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center mb-3">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h4 className="text-base sm:text-lg font-bold text-white mb-1">
              Kênh tạm thời gián đoạn tín hiệu
            </h4>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-md mb-5 leading-relaxed">
              {errorMessage ||
                "Luồng phát của đài truyền hình có thể đang bảo trì hoặc chuyển đổi đường truyền. Hãy thử bấm tải lại hoặc đổi kênh khác."}
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onRetry}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Thử tải lại</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. CENTER PLAYBACK CONTROLS (CHỈ HIỆN TRÊN MOBILE; FADE ĐỒNG BỘ 300MS CÙNG THANH DƯỚI) */}
        <div
          className={`sm:hidden absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center z-20 transition-opacity duration-300 ${
            showControls && !isLoading && !hasError && actionFeedback?.icon !== "seek"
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
              resetControlsTimeout();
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

        {/* THANH ĐIỀU KHIỂN DƯỚI ĐÁY */}
        <div
          data-live-controls
          onClick={(e) => e.stopPropagation()}
          className={`${LIVE_CONTROLS_BOTTOM_BAR_CLASS} ${showControls
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
            }`}
          style={{
            paddingBottom: isFullscreen ? "max(0.75rem, env(safe-area-inset-bottom, 0.75rem))" : undefined,
            paddingLeft: isFullscreen ? "max(0.75rem, env(safe-area-inset-left, 0.75rem))" : undefined,
            paddingRight: isFullscreen ? "max(0.75rem, env(safe-area-inset-right, 0.75rem))" : undefined,
          }}
        >
          <LiveEdgeProgressBar
            isAtLiveEdge={isAtLiveEdge}
            videoRef={videoRef}
            onSeekToTime={onSeekToTime}
            onGoToLiveEdge={onGoToLiveEdge}
            onResetControlsTimeout={resetControlsTimeout}
          />
          <div className="flex items-center justify-between gap-1 sm:gap-2">
          {/* CỤM TRÁI: PLAY/PAUSE + ÂM LƯỢNG + TRẠNG THÁI LIVE */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
            {!hasTouch && (
              <div className="hidden sm:flex items-center">
                <Tooltip content={isPlaying ? "Tạm dừng" : "Phát"} shortcut="Space" side="top" offset="player">
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? "Tạm dừng" : "Phát"}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
                  >
                    <span
                      key={isPlaying ? "bar-playing" : "bar-paused"}
                      className="flex items-center justify-center animate-in zoom-in-75 fade-in duration-150"
                    >
                      {isPlaying ? (
                        <YouTubePauseIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                      ) : (
                        <YouTubePlayIcon className="w-5 h-5 sm:w-6 sm:h-6 ml-0.5" />
                      )}
                    </span>
                  </button>
                </Tooltip>
              </div>
            )}

            {/* CỤM ÂM LƯỢNG (Mobile: chỉ nút Mute gọn; Desktop: có thanh trượt hover) */}
            {hasTouch ? (
              <button
                type="button"
                data-player-control="true"
                onClick={onToggleMute}
                aria-label={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
                className="w-9 h-9 rounded-full hover:bg-white/15 active:scale-90 flex items-center justify-center text-white transition cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
              >
                {isMuted || volume === 0 ? (
                  <YouTubeVolumeMuteIcon className="w-5 h-5 text-netflix-red" />
                ) : volume < 0.5 ? (
                  <YouTubeVolumeLowIcon className="w-5 h-5 text-white" />
                ) : (
                  <YouTubeVolumeHighIcon className="w-5 h-5 text-white" />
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
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white/90 hover:text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
                  >
                    {isMuted || volume === 0 ? (
                      <YouTubeVolumeMuteIcon className="w-5 h-5 text-netflix-red" />
                    ) : volume < 0.5 ? (
                      <YouTubeVolumeLowIcon className="w-5 h-5 text-white" />
                    ) : (
                      <YouTubeVolumeHighIcon className="w-5 h-5 text-white" />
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

          {/* CỤM PHẢI: BỘ CHỌN KÊNH THỐNG NHẤT + PHÍM TẮT GỢI Ý + PIP + FULLSCREEN */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink">
            <ChannelSourceSwitcher
              type="channel"
              currentName={selectedTvChannel?.name || "Chọn kênh"}
              currentIndex={activeChannelIndex}
              totalCount={activeChannelList.length}
              onPrevious={() => onSwitchChannel("prev")}
              onNext={() => onSwitchChannel("next")}
              onOpenList={onToggleChannelRail}
              isListOpen={showChannelRail}
            />

            <LiveShortcutPopover mode="tv" />

            {!hasTouch && (
              <Tooltip content="Xem thu nhỏ góc màn hình (PiP)" shortcut="I" side="top" offset="player">
                <button
                  type="button"
                  data-player-control="true"
                  onClick={onTogglePip}
                  aria-label="Xem thu nhỏ góc màn hình"
                  className={`w-9 h-9 sm:w-10 sm:h-10 hidden sm:flex rounded-full items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${isPip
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
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white flex items-center justify-center transition cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation"
              >
                {isFullscreen ? (
                  <YouTubeExitFullscreenIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                ) : (
                  <YouTubeFullscreenIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                )}
              </button>
            </Tooltip>
          </div>
          </div>
        </div>
      </div>

      {/* THÔNG TIN KÊNH PHÍA DƯỚI VIDEO (YOUTUBE / APPLE TV STYLE, SẠCH NHÃN MÀU MÈ) */}
      <div className="flex items-center justify-between gap-3 px-1 pt-0.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-7 rounded-lg bg-zinc-900 p-1 flex items-center justify-center shrink-0 overflow-hidden">
            <TvChannelLogo
              logo={selectedTvChannel.logo}
              name={selectedTvChannel.name}
              size="sm"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h2
                className="text-sm sm:text-base font-bold text-white truncate leading-[1.35]"
                title={selectedTvChannel.name}
              >
                {headerTitle.main}
              </h2>
              {isPlaying && <PlayingEqualizer />}
            </div>
            {metaParts.length > 0 && (
              <p className="text-xs text-zinc-400 truncate leading-[1.4]">
                {metaParts.join(" · ")}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className={isFullscreen ? "block" : "lg:hidden"}>
            <Tooltip
              content={showChannelRail ? "Đóng danh sách kênh (C)" : "Mở danh sách kênh (C)"}
              side="top"
            >
              <button
                type="button"
                onClick={onToggleChannelRail}
                aria-label={showChannelRail ? "Đóng danh sách kênh" : "Mở danh sách kênh"}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  showChannelRail
                    ? "bg-white text-zinc-950"
                    : "bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white"
                }`}
              >
                <Tv className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Danh sách kênh</span>
              </button>
            </Tooltip>
          </div>
          <Tooltip content={copied ? "Đã sao chép" : "Sao chép link stream HLS"} side="top" align="end">
            <button
              type="button"
              onClick={onCopy}
              aria-label="Sao chép link stream HLS"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-medium transition-colors cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">{copied ? "Đã sao chép" : "Sao chép"}</span>
            </button>
          </Tooltip>
        </div>
      </div>

      {/* PORTAL BOTTOM SHEET CHO MOBILE: KHÔNG BỊ CLIPPED BỞI CONTAINER */}
      {useMobilePortal &&
        typeof document !== "undefined" &&
        createPortal(channelDrawerMarkup, document.body)}
    </div>
  );
}

