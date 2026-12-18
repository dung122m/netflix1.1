"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";

export interface UseControlsAutoHideOptions {
  isPlaying: boolean;
  preventHide?: boolean;
  hideDelayMs?: number;
  initialShowControls?: boolean;
}

/**
 * Shared controls visibility and auto-hide timeout manager for live players.
 */
export function useControlsAutoHide({
  isPlaying,
  preventHide = false,
  hideDelayMs = 3000,
  initialShowControls = true,
}: UseControlsAutoHideOptions) {
  const [showControls, setShowControls] = useState(initialShowControls);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const preventHideRef = useRef(preventHide);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    preventHideRef.current = preventHide;
  }, [preventHide]);

  const clearControlsTimeout = useCallback(() => {
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
      controlsTimeoutRef.current = null;
    }
  }, []);

  const hideControlsImmediately = useCallback(() => {
    clearControlsTimeout();
    setShowControls(false);
  }, [clearControlsTimeout]);

  const resetControlsTimeout = useCallback(() => {
    setShowControls(true);
    clearControlsTimeout();
    if (isPlayingRef.current && !preventHideRef.current) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, hideDelayMs);
    }
  }, [hideDelayMs, clearControlsTimeout]);

  // Bảo đảm tự hẹn giờ ẩn nếu showControls đang bật khi video bắt đầu phát
  useEffect(() => {
    if (showControls && isPlaying && !preventHide && !controlsTimeoutRef.current) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
        controlsTimeoutRef.current = null;
      }, hideDelayMs);
    } else if (!isPlaying || preventHide) {
      clearControlsTimeout();
    }
  }, [showControls, isPlaying, preventHide, hideDelayMs, clearControlsTimeout]);

  useEffect(() => {
    return () => {
      clearControlsTimeout();
    };
  }, [clearControlsTimeout]);

  return {
    showControls,
    setShowControls,
    controlsTimeoutRef,
    resetControlsTimeout,
    hideControlsImmediately,
    clearControlsTimeout,
  };
}

export interface UseLiveStageClickOptions {
  isPlaying: boolean;
  isLoading: boolean;
  hasError: boolean;
  isMobile?: boolean;
  showControls: boolean;
  setShowControls: (show: boolean) => void;
  resetControlsTimeout: () => void;
  hideControlsImmediately: () => void;
  onTogglePlay: () => void;
  onToggleFullscreen: () => void;
  onSeek?: (seconds: number) => void;
}

/**
 * Shared stage click/double-click interaction for live players matching CinemaPlayer:
 * - Desktop: click anywhere on video stage to play/pause, double-click for fullscreen.
 * - Mobile: single tap to show/hide controls (or start when paused), double-tap to seek ±10s.
 */
export function useLiveStageClick({
  isPlaying,
  isLoading,
  hasError,
  isMobile = false,
  showControls,
  setShowControls,
  resetControlsTimeout,
  hideControlsImmediately,
  onTogglePlay,
  onToggleFullscreen,
  onSeek,
}: UseLiveStageClickOptions) {
  const singleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastSingleExecRef = useRef<number>(0);
  const lastFullscreenToggleRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (singleTimerRef.current) {
        clearTimeout(singleTimerRef.current);
        singleTimerRef.current = null;
      }
    };
  }, []);

  const isControlTarget = (target: HTMLElement | null) =>
    Boolean(
      target?.closest(
        '[data-player-control="true"], [data-live-controls], aside, button, a, input, select'
      )
    );

  const isTouchInteraction = (e: React.MouseEvent<HTMLDivElement>) =>
    (e.nativeEvent as PointerEvent)?.pointerType === "touch" ||
    (typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(pointer: coarse)").matches) ||
    isMobile;

  const handleStageDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isControlTarget(e.target as HTMLElement | null)) return;
      if (isTouchInteraction(e)) return;

      const now = Date.now();
      if (now - lastFullscreenToggleRef.current > 400) {
        lastFullscreenToggleRef.current = now;
        if (singleTimerRef.current) {
          clearTimeout(singleTimerRef.current);
          singleTimerRef.current = null;
        }
        if (now - lastSingleExecRef.current < 380) {
          onTogglePlay();
          lastSingleExecRef.current = 0;
        }
        onToggleFullscreen();
        resetControlsTimeout();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMobile, onTogglePlay, onToggleFullscreen, resetControlsTimeout]
  );

  const handleStageClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isControlTarget(e.target as HTMLElement | null)) return;

      const now = Date.now();
      const isTouch = isTouchInteraction(e);

      if (!isTouch) {
        const lastTap = lastTapRef.current;
        const isDoubleClick =
          (lastTap &&
            now - lastTap.time < 360 &&
            Math.abs(e.clientX - lastTap.x) < 120) ||
          e.detail >= 2;

        if (isDoubleClick) {
          if (singleTimerRef.current) {
            clearTimeout(singleTimerRef.current);
            singleTimerRef.current = null;
          }
          if (now - lastSingleExecRef.current < 360) {
            onTogglePlay();
            lastSingleExecRef.current = 0;
          }
          lastTapRef.current = null;
          lastFullscreenToggleRef.current = now;
          onToggleFullscreen();
          resetControlsTimeout();
          return;
        }

        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
        if (singleTimerRef.current) {
          clearTimeout(singleTimerRef.current);
        }
        // Chạy đồng bộ onTogglePlay + resetControlsTimeout tại cùng 1 thời điểm để nút dưới đáy & giữa màn khớp nhau
        singleTimerRef.current = setTimeout(() => {
          singleTimerRef.current = null;
          lastSingleExecRef.current = Date.now();
          onTogglePlay();
          resetControlsTimeout();
        }, 220);
        return;
      }

      // Touch / Mobile behavior
      const rect = e.currentTarget.getBoundingClientRect();
      const lastTap = lastTapRef.current;
      if (
        onSeek &&
        rect.width > 0 &&
        lastTap &&
        now - lastTap.time < 450 &&
        Math.abs(e.clientX - lastTap.x) < 130 &&
        Math.abs(e.clientY - lastTap.y) < 130
      ) {
        if (singleTimerRef.current) {
          clearTimeout(singleTimerRef.current);
          singleTimerRef.current = null;
        }
        lastTapRef.current = null;
        const xPct = (e.clientX - rect.left) / rect.width;
        onSeek(xPct < 0.5 ? -10 : 10);
        if (isPlaying) {
          hideControlsImmediately();
        }
        return;
      }

      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      if (!isPlaying && !isLoading && !hasError) {
        onTogglePlay();
        resetControlsTimeout();
        return;
      }
      if (singleTimerRef.current) {
        clearTimeout(singleTimerRef.current);
        singleTimerRef.current = null;
      }
      if (onSeek) {
        singleTimerRef.current = setTimeout(() => {
          singleTimerRef.current = null;
          if (!showControls) {
            setShowControls(true);
            resetControlsTimeout();
          } else {
            hideControlsImmediately();
          }
        }, 240);
      } else if (!showControls) {
        setShowControls(true);
        resetControlsTimeout();
      } else {
        hideControlsImmediately();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isPlaying,
      isLoading,
      hasError,
      isMobile,
      showControls,
      setShowControls,
      resetControlsTimeout,
      hideControlsImmediately,
      onTogglePlay,
      onToggleFullscreen,
      onSeek,
    ]
  );

  return { handleStageClick, handleStageDoubleClick };
}
