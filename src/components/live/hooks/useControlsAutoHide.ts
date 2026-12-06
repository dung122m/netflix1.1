"use client";

import { useState, useRef, useCallback, useEffect } from "react";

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
