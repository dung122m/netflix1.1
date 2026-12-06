"use client";

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  type RefObject,
  type MutableRefObject,
} from "react";
import Hls from "hls.js";
import {
  createResilientHls,
  teardownHlsAndMedia,
  playWithMutedFallback,
  measureLiveEdgeDrift,
} from "@/lib/player/hlsCoreEngine";
import type { FootballMatch, StreamServer } from "@/services/live/football/service";
import {
  getForwardBuffer,
  evaluateLiveMediaErrorRecovery,
} from "@/services/live/shared/liveBufferHelper";
import {
  getSourceQuality,
  parseServerDisplayLabel,
  findBestInitialServerIndex,
  findNextFallbackServerIndex,
} from "@/services/live/shared/serverSelectionHelper";
import { toCanonicalSourceUrl } from "@/services/live/shared/streamUrlHelper";
import {
  FOOTBALL_STREAM_PROXY_ENDPOINT,
  toPlayableHlsUrl,
  getFootballStreamUrl,
  isIframeStreamUrl,
} from "@/services/live/football/streamUrlHelper";
import { racePlayableServer } from "@/services/live/football/clientSourceProbe";
import type { LiveActionFeedback } from "../LiveSeekOverlay";

export interface UseLiveFootballHlsOptions {
  match?: FootballMatch;
  servers: StreamServer[];
  isActive: boolean;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  videoRef: RefObject<HTMLVideoElement | null>;
  volumeRef: MutableRefObject<number>;
  userMutedRef: MutableRefObject<boolean>;
  isMutedRef: MutableRefObject<boolean>;
  setIsMuted: (muted: boolean) => void;
  setIsPip: (pip: boolean) => void;
  setShowControls: (show: boolean) => void;
  resetControlsTimeout: () => void;
  triggerActionFeedback: (
    icon: LiveActionFeedback["icon"],
    text?: string,
  ) => void;
  scrollToPlayer: () => void;
}

/**
 * Manages live football HLS playback, proxy/server fallback, adaptive watchdog,
 * failed-source tracking, DVR live-edge synchronization, and transport actions.
 */
export function useLiveFootballHls({
  match,
  servers,
  isActive,
  isPlaying,
  setIsPlaying,
  videoRef,
  volumeRef,
  userMutedRef,
  isMutedRef,
  setIsMuted,
  setIsPip,
  setShowControls,
  resetControlsTimeout,
  triggerActionFeedback,
  scrollToPlayer,
}: UseLiveFootballHlsOptions) {
  const hlsRef = useRef<Hls | null>(null);
  const userPausedRef = useRef<boolean>(false);
  const lastLoadedUrlRef = useRef<string>("");
  const retryCountRef = useRef<number>(0);
  const fallbackCountRef = useRef<number>(0);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptIdRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const failedServersRef = useRef<Set<number>>(new Set());
  const failedSourcesByMatchRef = useRef<Record<string, Set<string>>>({});
  const prevMatchIdRef = useRef<string | undefined>(match?.id);
  const serversRef = useRef(servers);
  const isStoppedRef = useRef<boolean>(false);
  const useProxyFallbackRef = useRef<boolean>(false);
  const userSelectedServerRef = useRef<boolean>(false);

  const [failedSourcesByMatch, setFailedSourcesByMatch] = useState<
    Record<string, Set<string>>
  >({});
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [selectedServerIndex, setSelectedServerIndex] = useState(() => {
    return findBestInitialServerIndex(servers);
  });
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [useProxyFallback, setUseProxyFallback] = useState<boolean>(false);
  const [isRacingServer, setIsRacingServer] = useState<boolean>(
    () => servers.length > 1,
  );
  const [isAtLiveEdge, setIsAtLiveEdge] = useState<boolean>(true);
  const [, setLiveLatency] = useState<number>(0);

  useEffect(() => {
    serversRef.current = servers;
  }, [servers]);

  const activeMatchId = match?.id || "default";

  const currentMatchFailedUrls = useMemo(() => {
    return failedSourcesByMatch[activeMatchId] || new Set<string>();
  }, [failedSourcesByMatch, activeMatchId]);

  const markSourceFailed = useCallback(
    (rawUrl?: string | null, serverIndex?: number) => {
      if (serverIndex !== undefined && serverIndex >= 0) {
        failedServersRef.current.add(serverIndex);
      }
      const canonical = toCanonicalSourceUrl(rawUrl);
      if (!canonical) return;

      const currentSet =
        failedSourcesByMatchRef.current[activeMatchId] || new Set<string>();

      const nextSet = new Set(currentSet);
      nextSet.add(canonical);

      failedSourcesByMatchRef.current[activeMatchId] = nextSet;

      setFailedSourcesByMatch((prev) => ({
        ...prev,
        [activeMatchId]: nextSet,
      }));
    },
    [activeMatchId],
  );

  // Reset trạng thái server & player khi chuyển sang trận đấu khác
  useEffect(() => {
    if (prevMatchIdRef.current !== match?.id) {
      prevMatchIdRef.current = match?.id;
      const newMatchId = match?.id || "default";

      failedServersRef.current.clear();
      delete failedSourcesByMatchRef.current[newMatchId];
      setFailedSourcesByMatch((prev) => {
        const next = { ...prev };
        delete next[newMatchId];
        return next;
      });

      isStoppedRef.current = false;
      useProxyFallbackRef.current = false;
      setUseProxyFallback(false);
      fallbackCountRef.current = 0;
      userPausedRef.current = false;
      userSelectedServerRef.current = false;
      setHasError(false);
      setErrorMessage("");
      setIsLoading(true);

      const initialBestIdx = findBestInitialServerIndex(serversRef.current);
      setSelectedServerIndex(initialBestIdx);
      setIsRacingServer(serversRef.current.length > 1);
      setRetryNonce((prev) => prev + 1);
    }
  }, [match?.id]);

  // Fast-race song song tất cả server khi chọn trận (> 1 nguồn) để phát ngay nguồn sống đầu tiên
  useEffect(() => {
    if (!isActive || serversRef.current.length <= 1 || userSelectedServerRef.current) {
      setIsRacingServer(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    setIsRacingServer(true);

    racePlayableServer(serversRef.current, controller.signal)
      .then((winner) => {
        if (cancelled) return;
        if (winner) {
          if (winner.deadUrls.length > 0) {
            winner.deadUrls.forEach((deadUrl) => markSourceFailed(deadUrl));
          }
          useProxyFallbackRef.current = winner.needsProxy;
          setUseProxyFallback(winner.needsProxy);
          setSelectedServerIndex(winner.index);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsRacingServer(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [match?.id, isActive, markSourceFailed]);

  const availableServers = useMemo(() => {
    return servers.filter((s) => {
      if (!s.url) return false;
      const canonical = toCanonicalSourceUrl(s.url);
      return !currentMatchFailedUrls.has(canonical);
    });
  }, [servers, currentMatchFailedUrls]);

  const sortedAvailableServers = useMemo(() => {
    return [...availableServers].sort((a, b) => {
      return (
        (getSourceQuality(b) === "FHD" ? 3 : getSourceQuality(b) === "HD" ? 2 : 1) -
        (getSourceQuality(a) === "FHD" ? 3 : getSourceQuality(a) === "HD" ? 2 : 1)
      );
    });
  }, [availableServers]);

  const currentServer = useMemo<StreamServer | null>(() => {
    const chosen = servers[selectedServerIndex];
    if (
      chosen &&
      chosen.url &&
      !currentMatchFailedUrls.has(toCanonicalSourceUrl(chosen.url))
    ) {
      return chosen;
    }
    if (availableServers.length > 0) {
      const sorted = [...availableServers].sort((a, b) => {
        const score = (srv: StreamServer) => {
          const q = getSourceQuality(srv);
          return q === "FHD" ? 3 : q === "HD" ? 2 : 1;
        };
        return score(b) - score(a);
      });
      return sorted[0];
    }
    return null;
  }, [servers, selectedServerIndex, currentMatchFailedUrls, availableServers]);

  const currentAvailableIdx = useMemo(() => {
    return availableServers.findIndex(
      (s) =>
        toCanonicalSourceUrl(s.url) === toCanonicalSourceUrl(currentServer?.url),
    );
  }, [availableServers, currentServer?.url]);

  const isIframe = useMemo(
    () => isIframeStreamUrl(currentServer?.url),
    [currentServer?.url],
  );

  const activeUrl = currentServer
    ? getFootballStreamUrl(
        currentServer.url,
        Boolean(currentServer.isHls),
        useProxyFallback,
        currentServer.referer,
        currentServer.userAgent,
        currentServer.headerSig,
      )
    : "";

  const destroyHlsInstance = useCallback(() => {
    teardownHlsAndMedia(null, hlsRef.current);
    hlsRef.current = null;
  }, []);

  const resetMediaElement = useCallback((video: HTMLVideoElement | null) => {
    teardownHlsAndMedia(video, null);
  }, []);

  const safePause = useCallback(() => {
    userPausedRef.current = true;
    isPlayingRef.current = false;
    setIsPlaying(false);

    const video = videoRef.current;
    if (!video) return;
    try {
      video.pause();
    } catch {}
  }, [setIsPlaying, videoRef]);

  const safePlay = useCallback(
    (expectedAttemptId?: number) => {
      const video = videoRef.current;
      if (!video) return;

      if (userPausedRef.current || !isActive || isStoppedRef.current) {
        return;
      }
      if (
        expectedAttemptId !== undefined &&
        expectedAttemptId !== attemptIdRef.current
      ) {
        return;
      }

      playWithMutedFallback(
        video,
        (playing) => {
          if (
            expectedAttemptId !== undefined &&
            expectedAttemptId !== attemptIdRef.current
          ) {
            video.pause();
            return;
          }
          if (userPausedRef.current || !isActive) {
            video.pause();
            return;
          }
          isPlayingRef.current = playing;
          setIsPlaying(playing);
          if (playing) {
            setIsMuted(video.muted || video.volume === 0);
          } else {
            if (watchdogTimerRef.current) {
              clearTimeout(watchdogTimerRef.current);
              watchdogTimerRef.current = null;
            }
            setIsLoading(false);
            setHasError(false);
            setShowControls(true);
          }
        },
        (muted) => {
          setIsMuted(muted);
        },
      );
    },
    [isActive, setIsMuted, setIsPlaying, setShowControls, videoRef],
  );

  // Xử lý khi tab thay đổi (isActive true/false) - Cleanup tránh rò rỉ RAM
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!isActive) {
      safePause();
      resetMediaElement(video);
      destroyHlsInstance();
      lastLoadedUrlRef.current = "";
      if (
        typeof document !== "undefined" &&
        document.pictureInPictureElement === video
      ) {
        document.exitPictureInPicture().catch(() => {});
        setIsPip(false);
      }
    }
  }, [isActive, safePause, resetMediaElement, destroyHlsInstance, setIsPip, videoRef]);

  const executeServerFallback = useCallback(
    (customReason?: string) => {
      if (isStoppedRef.current) return;

      const failedUrl = lastLoadedUrlRef.current;
      const isProxyAttempt = failedUrl
        ? failedUrl.includes("/proxy") ||
          failedUrl.includes(FOOTBALL_STREAM_PROXY_ENDPOINT)
        : useProxyFallbackRef.current;

      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      attemptIdRef.current++;
      destroyHlsInstance();
      resetMediaElement(videoRef.current);
      lastLoadedUrlRef.current = "";

      const currentUrl = currentServer?.url || "";
      const isHttpsDirect =
        currentUrl.startsWith("https://") ||
        (currentUrl.startsWith("http://") &&
          /fptplay|akamaized|cloudfront|vtv|cdn|vietnam/i.test(currentUrl));

      const isPreKickoffNow = Boolean(
        (match?.timestamp &&
          match.timestamp > 0 &&
          match.timestamp !== Number.MAX_SAFE_INTEGER &&
          Date.now() < match.timestamp) ||
          match?.timeline === "upcoming",
      );

      const isFatalNotFound =
        customReason?.includes("404") ||
        customReason?.includes("không tồn tại");

      if (isPreKickoffNow) {
        failedServersRef.current.add(selectedServerIndex);
        if (currentUrl) {
          markSourceFailed(currentUrl, selectedServerIndex);
        }
        useProxyFallbackRef.current = false;
        setUseProxyFallback(false);

        const currentFailed =
          failedSourcesByMatchRef.current[activeMatchId] || new Set<string>();
        const nextIndex = findNextFallbackServerIndex(
            servers,
            currentFailed,
            selectedServerIndex,
          );

        if (nextIndex !== -1) {
          fallbackCountRef.current += 1;
          const toastText = `Máy chủ #${selectedServerIndex + 1} chưa có tín hiệu, đang thử máy chủ #${nextIndex + 1}...`;
          triggerActionFeedback("server", toastText);
          setIsLoading(true);
          setHasError(false);
          setErrorMessage("");
          setSelectedServerIndex(nextIndex);
          return;
        }

        isStoppedRef.current = true;
        setIsLoading(false);
        setHasError(true);
        setErrorMessage("Chưa có tín hiệu phát");
        return;
      }

      if (isHttpsDirect && !isProxyAttempt && !isFatalNotFound) {
        useProxyFallbackRef.current = true;
        setUseProxyFallback(true);
        const toastText = `Máy chủ #${selectedServerIndex + 1} ${customReason || "kết nối trực tiếp thất bại"}, đang thử qua cổng dự phòng (Proxy)...`;
        triggerActionFeedback("server", toastText);
        setIsLoading(true);
        setHasError(false);
        setErrorMessage("");
        return;
      }

      failedServersRef.current.add(selectedServerIndex);
      if (currentUrl) {
        markSourceFailed(currentUrl, selectedServerIndex);
      }
      useProxyFallbackRef.current = false;
      setUseProxyFallback(false);

      const currentFailed =
        failedSourcesByMatchRef.current[activeMatchId] || new Set<string>();
      const nextIndex = findNextFallbackServerIndex(
        servers,
        currentFailed,
        selectedServerIndex,
      );

      if (nextIndex !== -1) {
        fallbackCountRef.current += 1;
        const nextQuality = getSourceQuality(servers[nextIndex]);
        const qualityTag = nextQuality ? ` [${nextQuality}]` : "";
        const toastText = `Máy chủ #${selectedServerIndex + 1} ${customReason || "không phản hồi"}, đang chuyển sang máy chủ #${nextIndex + 1}${qualityTag}...`;
        triggerActionFeedback("server", toastText);
        setIsLoading(true);
        setHasError(false);
        setErrorMessage("");
        setSelectedServerIndex(nextIndex);
        return;
      }

      isStoppedRef.current = true;
      setIsLoading(false);
      setHasError(true);
      setErrorMessage("Không có nguồn phát khả dụng");
    },
    [
      servers,
      selectedServerIndex,
      currentServer?.url,
      match?.timestamp,
      match?.timeline,
      triggerActionFeedback,
      markSourceFailed,
      activeMatchId,
      destroyHlsInstance,
      resetMediaElement,
      videoRef,
    ],
  );

  const executeServerFallbackRef = useRef(executeServerFallback);
  const markSourceFailedRef = useRef(markSourceFailed);

  useEffect(() => {
    executeServerFallbackRef.current = executeServerFallback;
    markSourceFailedRef.current = markSourceFailed;
  }, [executeServerFallback, markSourceFailed]);

  // Khởi tạo luồng phát HLS tối ưu độ trễ thấp + Auto ABR + Watchdog
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentServer || !isActive || isRacingServer) return;

    if (isStoppedRef.current) {
      return;
    }

    if (isIframe) {
      setIsLoading(false);
      setHasError(false);
      setIsPlaying(true);
      return;
    }

    if (activeUrl === lastLoadedUrlRef.current && hlsRef.current) {
      return;
    }

    lastLoadedUrlRef.current = activeUrl;
    userPausedRef.current = false;
    retryCountRef.current = 0;
    setIsLoading(true);
    setHasError(false);
    setErrorMessage("");

    destroyHlsInstance();
    resetMediaElement(video);

    const effectiveUrl = toPlayableHlsUrl(currentServer.url);
    const isEffectiveHls =
      currentServer.isHls || effectiveUrl.includes(".m3u8");

    if (!isEffectiveHls && currentServer.format === "flv") {
      failedServersRef.current.add(selectedServerIndex);
      if (currentServer.url) {
        markSourceFailedRef.current(currentServer.url, selectedServerIndex);
      }

      const nextHlsIdx = servers.findIndex(
        (s, idx) =>
          !failedServersRef.current.has(idx) &&
          (s.isHls || toPlayableHlsUrl(s.url).includes(".m3u8")),
      );
      if (nextHlsIdx !== -1) {
        fallbackCountRef.current += 1;
        setSelectedServerIndex(nextHlsIdx);
        return;
      }

      isStoppedRef.current = true;
      setIsLoading(false);
      setHasError(true);
      setErrorMessage(
        "Định dạng này chưa được hỗ trợ trên trình duyệt này. Hãy chọn máy chủ HLS khác để xem trực tiếp!",
      );
      return;
    }

    const currentAttemptId = ++attemptIdRef.current;
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }

    let lastMediaProgressTime = Date.now();
    const watchdogStartTime = Date.now();

    const recordMediaProgress = () => {
      lastMediaProgressTime = Date.now();
    };

    const scheduleWatchdogCheck = (delayMs: number) => {
      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }

      watchdogTimerRef.current = setTimeout(() => {
        if (currentAttemptId !== attemptIdRef.current) return;
        if (isStoppedRef.current) return;
        const v = videoRef.current;
        const isActuallyPlaying =
          v && !v.paused && (v.currentTime > 0.05 || v.readyState >= 3);
        if (isActuallyPlaying) {
          if (watchdogTimerRef.current) {
            clearTimeout(watchdogTimerRef.current);
            watchdogTimerRef.current = null;
          }
          setIsLoading(false);
          return;
        }

        const now = Date.now();
        const timeSinceProgress = now - lastMediaProgressTime;
        const totalElapsed = now - watchdogStartTime;

        if (timeSinceProgress < 4000 && totalElapsed < 15000) {
          scheduleWatchdogCheck(3000);
          return;
        }

        executeServerFallbackRef.current("không phản hồi");
      }, delayMs);
    };

    scheduleWatchdogCheck(4500);

    let stallNudgeTimer: ReturnType<typeof setTimeout> | null = null;
    let mediaRecoveryTimer: ReturnType<typeof setTimeout> | null = null;
    let mediaRecoveryTimestamps: number[] = [];
    let lastMediaRecoveryAt = 0;
    let lastMediaErrorCt: number | null = null;
    let lastLatencySyncAt = 0;

    const onPlaybackConfirmed = () => {
      if (stallNudgeTimer) {
        clearTimeout(stallNudgeTimer);
        stallNudgeTimer = null;
      }
      if (currentAttemptId !== attemptIdRef.current) return;
      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      setIsLoading(false);
      setHasError(false);
      if (!userPausedRef.current) {
        isPlayingRef.current = true;
        setIsPlaying(true);
      }
      if (userSelectedServerRef.current) {
        userSelectedServerRef.current = false;
        scrollToPlayer();
      }
    };

    const syncLiveDrift = (force = false) => {
      const v = videoRef.current;
      if (!v) return;
      const now = Date.now();
      if (!force && now - lastLatencySyncAt < 1000) return;
      lastLatencySyncAt = now;
      const { drift, isAtLiveEdge: atEdge } = measureLiveEdgeDrift(
        v,
        hlsRef.current,
      );
      setLiveLatency((prev) => (prev === drift ? prev : drift));
      setIsAtLiveEdge((prev) => (prev === atEdge ? prev : atEdge));
    };

    const onTimeUpdateCheck = () => {
      const v = videoRef.current;
      if (!v) return;
      if (v.currentTime > 0.05) {
        onPlaybackConfirmed();
      }
      syncLiveDrift(false);
    };

    const onSeeked = () => {
      syncLiveDrift(true);
    };

    const onWaiting = () => {
      const v = videoRef.current;
      if (!v) return;

      if (stallNudgeTimer) clearTimeout(stallNudgeTimer);
      stallNudgeTimer = setTimeout(() => {
        const currentV = videoRef.current;
        if (!currentV || (!currentV.paused && currentV.readyState >= 3)) return;
        const currentForward = getForwardBuffer(currentV);
        if (currentForward > 0.1 && currentForward < 30) {
          currentV.currentTime += 0.1;
        } else if (
          hlsRef.current?.liveSyncPosition &&
          Number.isFinite(hlsRef.current.liveSyncPosition) &&
          hlsRef.current.liveSyncPosition > 0
        ) {
          const liveSync = hlsRef.current.liveSyncPosition;
          const hasSeekable = Boolean(
            currentV.seekable && currentV.seekable.length > 0,
          );
          const hasBuffered = Boolean(
            currentV.buffered && currentV.buffered.length > 0,
          );
          const minValidStart = hasSeekable
            ? hasBuffered
              ? Math.min(currentV.seekable.start(0), currentV.buffered.start(0))
              : currentV.seekable.start(0)
            : hasBuffered
              ? currentV.buffered.start(0)
              : 0;
          const isOutsideSeekable =
            (hasSeekable || hasBuffered) && currentV.currentTime < minValidStart;
          const isAheadOfLiveEdge = currentV.currentTime > liveSync + 2;

          if (isOutsideSeekable || isAheadOfLiveEdge) {
            currentV.currentTime = liveSync;
            setIsAtLiveEdge(true);
            setLiveLatency(0);
            hlsRef.current.startLoad();
          } else {
            hlsRef.current.startLoad(currentV.currentTime);
          }
        }
      }, 1800);
    };

    video.addEventListener("playing", onPlaybackConfirmed);
    video.addEventListener("timeupdate", onTimeUpdateCheck);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("progress", recordMediaProgress);
    video.addEventListener("waiting", onWaiting);

    let onNativeLoadedMetadata: (() => void) | null = null;
    let onNativeError: (() => void) | null = null;

    if (Hls.isSupported()) {
      const hls = createResilientHls({
        mode: "live",
        lowLatency: false,
        maxBufferLength: 12,
        maxMaxBufferLength: 20,
        maxBufferSize: 20 * 1000 * 1000,
      });

      hlsRef.current = hls;
      hls.loadSource(activeUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.FRAG_LOADING, recordMediaProgress);
      hls.on(Hls.Events.FRAG_LOADED, recordMediaProgress);
      hls.on(Hls.Events.FRAG_BUFFERED, recordMediaProgress);
      hls.on(Hls.Events.LEVEL_LOADED, recordMediaProgress);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (currentAttemptId !== attemptIdRef.current) return;
        hls.currentLevel = -1;
        hls.loadLevel = -1;
        hls.nextLevel = -1;
        const curVol = volumeRef.current || 0.9;
        video.volume = curVol;
        video.muted = userMutedRef.current;

        if (isActive && !userPausedRef.current) {
          safePlay(currentAttemptId);
        }
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (isStoppedRef.current) return;

        if (
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
          data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR
        ) {
          const httpStatus = data.response?.code;
          const reason = httpStatus
            ? `lỗi HTTP ${httpStatus}`
            : "không tải được luồng phát (m3u8)";
          executeServerFallbackRef.current(reason);
          return;
        }

        const httpStatus = data.response?.code;
        if (
          typeof httpStatus === "number" &&
          (httpStatus === 404 || httpStatus === 403 || httpStatus >= 500) &&
          (data.fatal || data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR)
        ) {
          executeServerFallbackRef.current(`lỗi HTTP ${httpStatus}`);
          return;
        }

        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR: {
              const v = videoRef.current;
              const minValidStart =
                v?.seekable && v.seekable.length > 0
                  ? v.buffered && v.buffered.length > 0
                    ? Math.min(v.seekable.start(0), v.buffered.start(0))
                    : v.seekable.start(0)
                  : v?.buffered && v.buffered.length > 0
                    ? v.buffered.start(0)
                    : null;
              const isOutsideSeekable = Boolean(
                v && minValidStart !== null && v.currentTime < minValidStart,
              );

              if (
                videoRef.current &&
                hls.liveSyncPosition &&
                Number.isFinite(hls.liveSyncPosition) &&
                isOutsideSeekable
              ) {
                videoRef.current.currentTime = hls.liveSyncPosition;
                setIsAtLiveEdge(true);
                setLiveLatency(0);
                hls.startLoad();
                return;
              }

              if (retryCountRef.current < 2) {
                retryCountRef.current++;
                hls.startLoad();
                return;
              }

              executeServerFallbackRef.current("bị gián đoạn kết nối");
              break;
            }
            case Hls.ErrorTypes.MEDIA_ERROR: {
              const v = videoRef.current;
              const nowMs = Date.now();
              const currentCt = v?.currentTime ?? 0;
              const sStart =
                v?.seekable && v.seekable.length > 0 ? v.seekable.start(0) : null;
              const sEnd =
                v?.seekable && v.seekable.length > 0
                  ? v.seekable.end(v.seekable.length - 1)
                  : null;
              const livePos =
                hls.liveSyncPosition && Number.isFinite(hls.liveSyncPosition)
                  ? hls.liveSyncPosition
                  : null;

              const decision = evaluateLiveMediaErrorRecovery({
                now: nowMs,
                recentErrorTimestamps: mediaRecoveryTimestamps,
                lastRecoveryAt: lastMediaRecoveryAt,
                lastErrorTimeSec: lastMediaErrorCt,
                currentTimeSec: currentCt,
                seekableStartSec: sStart,
                seekableEndSec: sEnd,
                liveSyncPositionSec: livePos,
              });

              mediaRecoveryTimestamps = decision.nextTimestamps;
              lastMediaErrorCt = currentCt;

              if (decision.action === "fallback") {
                executeServerFallbackRef.current("luồng phát gặp lỗi giải mã");
                break;
              }

              const runMediaRecovery = () => {
                if (
                  currentAttemptId !== attemptIdRef.current ||
                  hlsRef.current !== hls ||
                  isStoppedRef.current
                ) {
                  return;
                }
                lastMediaRecoveryAt = Date.now();
                const targetVideo = videoRef.current;
                if (decision.seekToSec !== null && targetVideo) {
                  try {
                    targetVideo.currentTime = decision.seekToSec;
                  } catch {}
                }
                if (decision.action === "swap_and_recover") {
                  hls.swapAudioCodec();
                }
                if (decision.seekToSec !== null) {
                  const targetSec = decision.seekToSec;
                  hls.once(Hls.Events.MEDIA_ATTACHED, () => {
                    if (
                      currentAttemptId !== attemptIdRef.current ||
                      hlsRef.current !== hls
                    ) {
                      return;
                    }
                    try {
                      if (videoRef.current) {
                        videoRef.current.currentTime = targetSec;
                      }
                      hls.startLoad(targetSec);
                    } catch {}
                  });
                }
                hls.recoverMediaError();
              };

              if (mediaRecoveryTimer) {
                clearTimeout(mediaRecoveryTimer);
                mediaRecoveryTimer = null;
              }
              if (decision.delayMs > 0) {
                mediaRecoveryTimer = setTimeout(() => {
                  mediaRecoveryTimer = null;
                  runMediaRecovery();
                }, decision.delayMs);
              } else {
                runMediaRecovery();
              }
              break;
            }
            default:
              executeServerFallbackRef.current("gặp sự cố luồng phát");
              break;
          }
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = activeUrl;
      const curVol = volumeRef.current || 0.9;
      video.volume = curVol;
      video.muted = isMutedRef.current;

      onNativeLoadedMetadata = () => {
        if (currentAttemptId !== attemptIdRef.current) return;
        if (isActive && !userPausedRef.current) {
          safePlay(currentAttemptId);
        }
      };

      onNativeError = () => {
        if (currentAttemptId !== attemptIdRef.current) return;
        if (isStoppedRef.current) return;
        executeServerFallbackRef.current("không thể phát trên thiết bị này");
      };

      video.addEventListener("loadedmetadata", onNativeLoadedMetadata);
      video.addEventListener("error", onNativeError);
    }

    return () => {
      if (stallNudgeTimer) {
        clearTimeout(stallNudgeTimer);
        stallNudgeTimer = null;
      }
      if (mediaRecoveryTimer) {
        clearTimeout(mediaRecoveryTimer);
        mediaRecoveryTimer = null;
      }
      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      destroyHlsInstance();
      video.removeEventListener("playing", onPlaybackConfirmed);
      video.removeEventListener("timeupdate", onTimeUpdateCheck);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("progress", recordMediaProgress);
      video.removeEventListener("waiting", onWaiting);
      if (onNativeLoadedMetadata) {
        video.removeEventListener("loadedmetadata", onNativeLoadedMetadata);
      }
      if (onNativeError) {
        video.removeEventListener("error", onNativeError);
      }
      if (video) {
        resetMediaElement(video);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- servers and fallbacks are ref-stabilized to prevent destroying playback on parent polling
  }, [
    selectedServerIndex,
    currentServer?.url,
    activeUrl,
    isActive,
    isIframe,
    isRacingServer,
    retryNonce,
  ]);

  const handleRetry = useCallback(() => {
    isStoppedRef.current = false;
    failedServersRef.current.clear();
    delete failedSourcesByMatchRef.current[activeMatchId];
    setFailedSourcesByMatch((prev) => {
      if (!prev[activeMatchId]) return prev;
      const next = { ...prev };
      delete next[activeMatchId];
      return next;
    });
    fallbackCountRef.current = 0;
    useProxyFallbackRef.current = false;
    setUseProxyFallback(false);
    lastLoadedUrlRef.current = "";
    userPausedRef.current = false;
    setHasError(false);
    setErrorMessage("");
    setIsLoading(true);
    const bestIdx = findBestInitialServerIndex(servers);
    setSelectedServerIndex(bestIdx);
    setRetryNonce((prev) => prev + 1);
    triggerActionFeedback("server", "Đang thử kết nối lại...");
  }, [servers, activeMatchId, triggerActionFeedback]);

  const goToLiveEdge = useCallback(() => {
    const video = videoRef.current;
    const hls = hlsRef.current;
    if (!video) return;
    const livePos = hls?.liveSyncPosition;
    if (livePos && Number.isFinite(livePos) && livePos > 0) {
      video.currentTime = livePos;
    } else if (video.seekable && video.seekable.length > 0) {
      video.currentTime = Math.max(
        0,
        video.seekable.end(video.seekable.length - 1) - 1,
      );
    } else if (
      video.duration &&
      Number.isFinite(video.duration) &&
      video.duration > 0 &&
      video.duration < 1800
    ) {
      video.currentTime = Math.max(0, video.duration - 1);
    }
    setIsAtLiveEdge(true);
    setLiveLatency(0);
    triggerActionFeedback("seek", "🔴 Về live");
  }, [triggerActionFeedback, videoRef]);

  const togglePlay = useCallback(() => {
    if (!videoRef.current) return;
    if (isPlaying) {
      safePause();
      setShowControls(true);
      triggerActionFeedback("pause");
    } else {
      userPausedRef.current = false;
      const video = videoRef.current;
      const hls = hlsRef.current;
      const livePos = hls?.liveSyncPosition;

      const isOutsideSeekable =
        video.seekable &&
        video.seekable.length > 0 &&
        video.currentTime < video.seekable.start(0);

      if (
        isOutsideSeekable &&
        livePos &&
        Number.isFinite(livePos) &&
        livePos > 0
      ) {
        video.currentTime = livePos;
        setIsAtLiveEdge(true);
        setLiveLatency(0);
      }

      safePlay();
      triggerActionFeedback("play");
      resetControlsTimeout();
    }
  }, [
    isPlaying,
    safePause,
    safePlay,
    resetControlsTimeout,
    setShowControls,
    triggerActionFeedback,
    videoRef,
  ]);

  const handleSwitchServer = useCallback(
    (direction: "next" | "prev") => {
      if (servers.length <= 1) return;
      fallbackCountRef.current = 0;

      // Nếu tất cả hoặc chỉ còn <= 1 máy chủ chưa lỗi, reset trạng thái lỗi để xoay vòng thử lại toàn bộ nguồn
      let pool = availableServers;
      if (pool.length <= 1) {
        failedServersRef.current.clear();
        delete failedSourcesByMatchRef.current[activeMatchId];
        setFailedSourcesByMatch((prev) => {
          if (!prev[activeMatchId]) return prev;
          const next = { ...prev };
          delete next[activeMatchId];
          return next;
        });
        pool = servers;
      }

      const currentIdx = pool.findIndex(
        (s) =>
          toCanonicalSourceUrl(s.url) ===
          toCanonicalSourceUrl(currentServer?.url),
      );
      let targetPoolIdx = 0;
      if (currentIdx !== -1) {
        targetPoolIdx =
          direction === "next"
            ? (currentIdx + 1) % pool.length
            : (currentIdx - 1 + pool.length) % pool.length;
      } else {
        targetPoolIdx =
          direction === "next"
            ? (selectedServerIndex + 1) % pool.length
            : (selectedServerIndex - 1 + pool.length) % pool.length;
      }
      const targetServer = pool[targetPoolIdx];
      if (!targetServer) return;

      const targetIdx = servers.findIndex(
        (s) =>
          toCanonicalSourceUrl(s.url) ===
          toCanonicalSourceUrl(targetServer.url),
      );
      if (targetIdx === -1) return;

      isStoppedRef.current = false;
      useProxyFallbackRef.current = false;
      setUseProxyFallback(false);
      lastLoadedUrlRef.current = "";
      setHasError(false);
      setErrorMessage("");
      setIsLoading(true);
      setSelectedServerIndex(targetIdx);
      setRetryNonce((prev) => prev + 1);
      const q = getSourceQuality(targetServer);
      const qBadge = q ? ` [${q}]` : "";
      const displayLabel = parseServerDisplayLabel(targetServer, targetIdx);
      triggerActionFeedback("server", `${displayLabel}${qBadge}`);
    },
    [
      availableServers,
      activeMatchId,
      currentServer?.url,
      selectedServerIndex,
      servers,
      triggerActionFeedback,
    ],
  );

  const handleSelectServerOption = useCallback(
    (
      server: StreamServer,
      options?: {
        feedbackText?: string;
        bumpRetryNonce?: boolean;
        onDone?: () => void;
      },
    ) => {
      const isSelected =
        toCanonicalSourceUrl(currentServer?.url) ===
        toCanonicalSourceUrl(server.url);
      if (isSelected && isPlayingRef.current && !hasError) {
        scrollToPlayer();
        options?.onDone?.();
        return;
      }
      const origIdx = servers.findIndex(
        (srv) =>
          toCanonicalSourceUrl(srv.url) === toCanonicalSourceUrl(server.url),
      );
      const targetIdx = origIdx !== -1 ? origIdx : 0;
      userSelectedServerRef.current = true;
      fallbackCountRef.current = 0;
      isStoppedRef.current = false;
      useProxyFallbackRef.current = false;
      setUseProxyFallback(false);
      lastLoadedUrlRef.current = "";
      setHasError(false);
      setErrorMessage("");
      setIsLoading(true);
      setSelectedServerIndex(targetIdx);
      if (options?.bumpRetryNonce) {
        setRetryNonce((prev) => prev + 1);
      }
      if (options?.feedbackText) {
        triggerActionFeedback("server", options.feedbackText);
      }
      options?.onDone?.();
    },
    [currentServer?.url, hasError, scrollToPlayer, servers, triggerActionFeedback],
  );

  return {
    hlsRef,
    userPausedRef,
    activeMatchId,
    selectedServerIndex,
    isLoading,
    hasError,
    errorMessage,
    isIframe,
    isAtLiveEdge,
    setIsAtLiveEdge,
    setLiveLatency,
    availableServers,
    sortedAvailableServers,
    currentServer,
    currentAvailableIdx,
    safePlay,
    handleRetry,
    goToLiveEdge,
    togglePlay,
    handleSwitchServer,
    handleSelectServerOption,
  };
}
