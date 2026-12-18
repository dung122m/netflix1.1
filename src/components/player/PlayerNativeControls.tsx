"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { PlayerScrubBar, PlayerTimeDisplay } from "./PlayerScrubBar";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  YouTubePlayIcon,
  YouTubePauseIcon,
  YouTubePrevIcon,
  YouTubeNextIcon,
  YouTubeVolumeHighIcon,
  YouTubeVolumeLowIcon,
  YouTubeVolumeMuteIcon,
  YouTubeSettingsIcon,
  YouTubeMiniplayerIcon,
  YouTubeTheaterIcon,
  YouTubeFullscreenIcon,
  YouTubeExitFullscreenIcon,
  YouTubeSeek5BackIcon,
  YouTubeSeek5ForwardIcon,
  YouTubeSeek10BackIcon,
  YouTubeSeek10ForwardIcon,
} from "./PlayerIcons";
import { PlayerSettingsMenu, QualityLevel, VideoFit } from "./PlayerSettingsMenu";

// Re-export biểu tượng & types để không làm vỡ import hiện tại của CinemaPlayer, LivePlayer, LiveTvClient, VolumeOsdPill
export {
  YouTubePlayIcon,
  YouTubePauseIcon,
  YouTubePrevIcon,
  YouTubeNextIcon,
  YouTubeVolumeHighIcon,
  YouTubeVolumeLowIcon,
  YouTubeVolumeMuteIcon,
  YouTubeSettingsIcon,
  YouTubeMiniplayerIcon,
  YouTubeTheaterIcon,
  YouTubeFullscreenIcon,
  YouTubeExitFullscreenIcon,
  YouTubeSeek5BackIcon,
  YouTubeSeek5ForwardIcon,
  YouTubeSeek10BackIcon,
  YouTubeSeek10ForwardIcon,
};
export type { VideoFit };

interface PlayerNativeControlsProps {
  showControls: boolean;
  isPlaying: boolean;
  isBuffering?: boolean;
  isSeeking?: boolean;
  suppressCenterControls?: boolean;
  isMuted: boolean;
  volume: number;
  playbackSpeed: number;
  qualityLevels: QualityLevel[];
  currentQualityIndex: number;
  videoFit?: VideoFit;
  isFullscreen: boolean;
  isNativeVideo: boolean;
  isMobile?: boolean;
  knownDuration?: number;
  embedSrc?: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  title?: string;
  activeEpisodeName?: string;
  prevEpisode?: { name?: string; slug?: string } | null;
  nextEpisode?: { name?: string; slug?: string } | null;
  onTogglePlayPause: () => void;
  onSeekFeedback: (txt: string) => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onSpeedChange: (speed: number) => void;
  onQualityChange: (levelIndex: number) => void;
  onVideoFitChange?: (fit: VideoFit) => void;
  onTogglePiP: () => void;
  onUseIframeFallback: () => void;
  isTheaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  onToggleFullscreen: () => void;
  onSwitchEpisode?: (slug: string) => void;
  onUserInteraction?: () => void;
  onSeekStart?: () => void;
  onSeek?: (targetTime: number) => void;
  autoNextEpisode?: boolean;
  onToggleAutoNextEpisode?: () => void;
  autoSubtitle?: boolean;
  onToggleAutoSubtitle?: () => void;
}

export const PlayerNativeControls: React.FC<PlayerNativeControlsProps> = React.memo(
  function PlayerNativeControls({
    showControls,
    isPlaying,
    isBuffering = false,
    isSeeking = false,
    suppressCenterControls = false,
    isMuted,
    volume,
    playbackSpeed,
    qualityLevels,
    currentQualityIndex,
    videoFit = "contain",
    isFullscreen,
    isNativeVideo,
    isMobile,
    knownDuration,
    embedSrc,
    videoRef,
    prevEpisode,
    nextEpisode,
    onTogglePlayPause,
    onSeekFeedback,
    onToggleMute,
    onVolumeChange,
    onSpeedChange,
    onQualityChange,
    onVideoFitChange,
    onTogglePiP,
    onUseIframeFallback,
    isTheaterMode = false,
    onToggleTheaterMode,
    onToggleFullscreen,
    onSwitchEpisode,
    onUserInteraction,
    onSeekStart,
    onSeek,
    autoNextEpisode = true,
    onToggleAutoNextEpisode,
    autoSubtitle = true,
    onToggleAutoSubtitle,
  }) {
    const [showSettings, setShowSettings] = useState(false);
    const [loopVideo, setLoopVideo] = useState(false);
    const [isScrubbingBar, setIsScrubbingBar] = useState(false);
    const settingsBtnRef = useRef<HTMLButtonElement>(null);

    // Nhận diện thiết bị cảm ứng / điện thoại (đảm bảo không bị ảnh hưởng bởi độ phân giải khi xoay ngang)
    const [hasTouch, setHasTouch] = useState(false);
    useEffect(() => {
      const checkTouch = () => {
        const isTouch =
          (typeof window !== "undefined" &&
            window.matchMedia &&
            window.matchMedia("(pointer: coarse)").matches) ||
          (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0) ||
          (typeof window !== "undefined" && "ontouchstart" in window);
        setHasTouch(Boolean(isTouch));
      };
      checkTouch();
    }, []);

    const isMobileDevice = isMobile ?? hasTouch;

    // Kích hoạt lặp lại video
    useEffect(() => {
      if (videoRef.current) {
        videoRef.current.loop = loopVideo;
      }
    }, [loopVideo, videoRef]);

    const handleCloseSettings = useCallback(() => {
      setShowSettings(false);
    }, []);

    // Controls hiển thị khi showControls=true hoặc khi đang mở bảng cài đặt
    const isOverlayVisible = showControls || showSettings;
    const hideCenterForSeek =
      isSeeking || isScrubbingBar || (isPlaying && suppressCenterControls);

    // Nhãn chất lượng hiện tại
    const currentQualityLabel =
      currentQualityIndex === -1
        ? ""
        : qualityLevels.find((q) => q.id === currentQualityIndex)?.label || "HD";

    return (
      <div
        className={`cinema-player-controls-container absolute inset-0 transition-opacity duration-300 z-30 pointer-events-none select-none ${
          isOverlayVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        {/* 1. CENTER PLAYBACK CONTROLS (CHỈ HIỆN TRÊN MOBILE KHI KHÔNG ĐANG TUA; DESKTOP DÙNG BURST KHI BẤM PLAY/PAUSE) */}
        {isBuffering ? (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none select-none z-10 flex flex-col items-center justify-center">
            <div className="w-12 h-12 sm:w-14 sm:h-14 border-[3px] border-white/20 border-t-white rounded-full animate-spin shadow-2xl" />
          </div>
        ) : isMobileDevice && !hideCenterForSeek ? (
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none z-10"
          >
            {/* Nút Play / Pause giữa màn hình trên thiết bị cảm ứng */}
            <button
              type="button"
              data-player-control="true"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlayPause();
                onUserInteraction?.();
              }}
              aria-label={isPlaying ? "Tạm dừng" : "Phát"}
              className={`${
                isOverlayVisible ? "pointer-events-auto" : "pointer-events-none"
              } w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-black/50 hover:bg-black/70 active:scale-90 text-white flex items-center justify-center shadow-2xl backdrop-blur-md transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40 touch-manipulation`}
            >
              <span
                key={isPlaying ? "center-playing" : "center-paused"}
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
        ) : null}

        {/* 3. BOTTOM CONTROLS BAR */}
        <div
          data-player-control="true"
          onClick={(e) => {
            e.stopPropagation();
            onUserInteraction?.();
          }}
          onMouseMove={onUserInteraction}
          onPointerMove={onUserInteraction}
          onTouchStart={onUserInteraction}
          className="pointer-events-auto cinema-player-controls absolute bottom-0 inset-x-0 w-full bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-6 pb-2 sm:pb-3 px-3 sm:px-5 z-20 transition-all"
          style={{
            paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0.5rem))",
            paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0.75rem))",
            paddingRight: "max(0.75rem, env(safe-area-inset-right, 0.75rem))",
          }}
        >
          <PlayerScrubBar
            videoRef={videoRef}
            isNativeVideo={isNativeVideo}
            knownDuration={knownDuration}
            onSeekFeedback={onSeekFeedback}
            onScrubStart={() => {
              setIsScrubbingBar(true);
              onSeekStart?.();
              onUserInteraction?.();
            }}
            onScrubEnd={() => {
              setIsScrubbingBar(false);
              onUserInteraction?.();
            }}
            onSeek={onSeek}
          />

          <div className="flex items-center justify-between text-white mt-1">
            {/* CỤM TRÁI: PLAY/PAUSE, TẬP TRƯỚC/TIẾP, TUA 5S, ÂM LƯỢNG, THỜI GIAN */}
            <div className="flex items-center gap-1 sm:gap-2">
              {prevEpisode?.slug && onSwitchEpisode && (
                <Tooltip content={`Tập trước: ${prevEpisode.name || ""}`} shortcut="Shift+P" side="top" offset="player">
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={() => onSwitchEpisode(prevEpisode.slug!)}
                    aria-label={`Tập trước: ${prevEpisode.name || ""}`}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white/90 hover:text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    <YouTubePrevIcon className="w-5 h-5" />
                  </button>
                </Tooltip>
              )}

              <Tooltip content={isPlaying ? "Tạm dừng" : "Phát"} shortcut="Space" side="top" align="start" offset="player">
                <button
                  type="button"
                  data-player-control="true"
                  onClick={onTogglePlayPause}
                  aria-label={isPlaying ? "Tạm dừng" : "Phát"}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40"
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

              {nextEpisode?.slug && onSwitchEpisode && (
                <Tooltip content={`Tập tiếp: ${nextEpisode.name || ""}`} shortcut="Shift+N" side="top" offset="player">
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={() => onSwitchEpisode(nextEpisode.slug!)}
                    aria-label={`Tập tiếp: ${nextEpisode.name || ""}`}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white/90 hover:text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    <YouTubeNextIcon className="w-5 h-5" />
                  </button>
                </Tooltip>
              )}

              <div className="flex items-center group/vol">
                <Tooltip content={isMuted ? "Bật tiếng" : "Tắt tiếng"} shortcut="M" side="top" offset="player">
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={onToggleMute}
                    aria-label={isMuted ? "Bật tiếng" : "Tắt tiếng"}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white/90 hover:text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    {isMuted || volume === 0 ? (
                      <YouTubeVolumeMuteIcon className="w-5 h-5 text-netflix-red" />
                    ) : volume < 0.5 ? (
                      <YouTubeVolumeLowIcon className="w-5 h-5" />
                    ) : (
                      <YouTubeVolumeHighIcon className="w-5 h-5" />
                    )}
                  </button>
                </Tooltip>
                {!isMobileDevice && (
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={isMuted ? 0 : volume}
                    onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                    onPointerUp={(e) => e.currentTarget.blur()}
                    aria-label="Âm lượng"
                    className="w-0 opacity-0 group-hover/vol:w-16 sm:group-hover/vol:w-20 group-hover/vol:opacity-100 group-focus-within/vol:w-16 sm:group-focus-within/vol:w-20 group-focus-within/vol:opacity-100 transition-all duration-200 ease-out accent-netflix-red h-1 bg-white/25 rounded-full cursor-pointer hidden sm:inline-block outline-none"
                  />
                )}
              </div>

              <PlayerTimeDisplay
                videoRef={videoRef}
                isNativeVideo={isNativeVideo}
                knownDuration={knownDuration}
              />
            </div>

            {/* CỤM PHẢI: CÀI ĐẶT, PIP, THEATER, FULLSCREEN */}
            <div className="flex items-center gap-0.5 sm:gap-1.5 relative">
              <div className="relative">
                <Tooltip content="Cài đặt" side="top" offset="player">
                  <button
                    ref={settingsBtnRef}
                    type="button"
                    data-player-control="true"
                    onClick={() => setShowSettings((prev) => !prev)}
                    aria-label="Cài đặt trình phát"
                    aria-expanded={showSettings}
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 flex items-center justify-center transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                      showSettings ? "bg-white/20 text-white rotate-45" : "text-white/90 hover:text-white"
                    }`}
                  >
                    <YouTubeSettingsIcon className="w-5 h-5 transition-transform duration-300" />
                  </button>
                </Tooltip>

                <PlayerSettingsMenu
                  isOpen={showSettings}
                  onClose={handleCloseSettings}
                  anchorRef={settingsBtnRef}
                  playbackSpeed={playbackSpeed}
                  qualityLevels={qualityLevels}
                  currentQualityIndex={currentQualityIndex}
                  currentQualityLabel={currentQualityLabel}
                  videoFit={videoFit}
                  isNativeVideo={isNativeVideo}
                  embedSrc={embedSrc}
                  loopVideo={loopVideo}
                  onToggleLoop={() => setLoopVideo((prev) => !prev)}
                  onSpeedChange={onSpeedChange}
                  onQualityChange={onQualityChange}
                  onVideoFitChange={onVideoFitChange}
                  onUseIframeFallback={onUseIframeFallback}
                  autoNextEpisode={autoNextEpisode}
                  onToggleAutoNextEpisode={onToggleAutoNextEpisode}
                  autoSubtitle={autoSubtitle}
                  onToggleAutoSubtitle={onToggleAutoSubtitle}
                />
              </div>

              {!isMobileDevice && (
                <Tooltip content="Hình trong hình (PiP)" shortcut="P" side="top" offset="player">
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={onTogglePiP}
                    aria-label="Hình trong hình (PiP)"
                    className="hidden sm:inline-flex w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white/90 hover:text-white items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    <YouTubeMiniplayerIcon className="w-5 h-5" />
                  </button>
                </Tooltip>
              )}

              {onToggleTheaterMode && !isFullscreen && (
                <Tooltip content={isTheaterMode ? "Thu nhỏ chế độ rạp phim" : "Chế độ rạp phim"} shortcut="T" side="top" offset="player">
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={onToggleTheaterMode}
                    aria-label={isTheaterMode ? "Thu nhỏ chế độ rạp phim" : "Chế độ rạp phim"}
                    className={`hidden sm:inline-flex w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                      isTheaterMode ? "text-netflix-red" : "text-white/90 hover:text-white"
                    }`}
                  >
                    <YouTubeTheaterIcon className="w-5 h-5" />
                  </button>
                </Tooltip>
              )}

              <Tooltip content={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"} shortcut="F" side="top" align="end" offset="player">
                <button
                  type="button"
                  data-player-control="true"
                  onClick={onToggleFullscreen}
                  aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 active:scale-90 text-white/90 hover:text-white flex items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  {isFullscreen ? (
                    <YouTubeExitFullscreenIcon className="w-5 h-5" />
                  ) : (
                    <YouTubeFullscreenIcon className="w-5 h-5" />
                  )}
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

export default PlayerNativeControls;
