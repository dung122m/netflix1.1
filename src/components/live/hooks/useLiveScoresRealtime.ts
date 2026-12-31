"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import type { FootballMatch } from "@/services/live/football/service";
import type {
  LiveMatchScore,
  NormalizedMatchSummary,
} from "@/services/live/football/types";
import {
  LIVE_MATCHES_MAX_SSR_AGE_MS,
  shouldRefreshOnTabFocus,
  shouldRefreshLiveMatchesOnMount,
} from "@/services/live/football/matchCenterRealtime";
import { isVerifiedScoreboardMatch } from "@/services/live/football/canonicalLeagues";
import {
  fetchDirectScoreboardEvents,
  fetchDirectScorepanelEvents,
  extractActiveLeagueSlugs,
} from "@/services/live/football/espnDirectClient";
import { buildScoresMap } from "@/services/live/football/matcher";
import { pickFresherMatchClock } from "@/services/live/football/liveStatus";

/**
 * Hợp nhất tỷ số/đồng hồ theo chiều tiến đơn điệu cho cùng eventId đang live,
 * tránh snapshot cache cũ hơn (ví dụ SSR 4 phút trước) kéo lùi phút/tỷ số mới hơn.
 */
function mergeMonotonicScore(
  existing: LiveMatchScore | undefined,
  incoming: LiveMatchScore,
): LiveMatchScore {
  if (
    existing &&
    existing.eventId === incoming.eventId &&
    existing.status === "live" &&
    incoming.status === "live"
  ) {
    return {
      ...incoming,
      team1Score: Math.max(existing.team1Score, incoming.team1Score),
      team2Score: Math.max(existing.team2Score, incoming.team2Score),
      homeScore: Math.max(existing.homeScore, incoming.homeScore),
      awayScore: Math.max(existing.awayScore, incoming.awayScore),
      displayClock:
        pickFresherMatchClock(existing.displayClock, incoming.displayClock) ||
        incoming.displayClock,
    };
  }
  return incoming;
}

export interface UseLiveScoresRealtimeOptions {
  initialMatches: FootballMatch[];
  initialUpdatedAt?: string;
  initialScores?: Record<string, LiveMatchScore> | null;
  isActive: boolean;
  isTheaterMode?: boolean;
}

/**
 * Manages live football match list polling (every 5m + tab-focus refresh),
 * live score polling (every 30s list / 60s theater when live, 5m idle + tab-focus refresh),
 * and the 60s kickoff wall-clock tick.
 */
export function useLiveScoresRealtime({
  initialMatches,
  initialUpdatedAt,
  initialScores,
  isActive,
  isTheaterMode = false,
}: UseLiveScoresRealtimeOptions) {
  const [liveMatches, setLiveMatches] =
    useState<FootballMatch[]>(initialMatches);
  // Chỉ khởi tạo true ngay từ frame đầu nếu SSR có 0 trận (trùng khớp 100% giữa server và client)
  const [isMatchesRefreshing, setIsMatchesRefreshing] = useState<boolean>(
    () => initialMatches.length === 0,
  );

  useEffect(() => {
    if (initialMatches.length === 0) return;
    const isInitialStale = shouldRefreshLiveMatchesOnMount({
      matches: initialMatches,
      updatedAt: initialUpdatedAt,
    });
    if (!isInitialStale) {
      setLiveMatches(initialMatches);
    }
  }, [initialMatches, initialUpdatedAt]);

  const parsedInitialUpdatedAt = initialUpdatedAt ? Date.parse(initialUpdatedAt) : NaN;
  const isMatchesFetchingRef = useRef(false);
  const wasActiveMatchesRef = useRef(isActive);
  const lastFetchedMatchesTimeRef = useRef<number>(
    !Number.isNaN(parsedInitialUpdatedAt) ? parsedInitialUpdatedAt : 0,
  );
  const initialMatchesRef = useRef(initialMatches);
  initialMatchesRef.current = initialMatches;
  const initialUpdatedAtRef = useRef(initialUpdatedAt);
  initialUpdatedAtRef.current = initialUpdatedAt;
  const liveMatchesRef = useRef(liveMatches);
  liveMatchesRef.current = liveMatches;
  const staleFallbackMatchesRef = useRef<FootballMatch[]>([]);

  // Tự động làm mới ngay nếu snapshot SSR bị rỗng/stale, và định kỳ mỗi 5 phút
  useEffect(() => {
    if (!isActive) {
      wasActiveMatchesRef.current = false;
      return;
    }

    let isEffectActive = true;
    const abortController = new AbortController();
    let emptyRetryTimer: ReturnType<typeof setTimeout> | null = null;

    const refreshMatches = async (retryAttempt = 0, forceNoStore = false) => {
      if (typeof document !== "undefined" && document.hidden) {
        if (isEffectActive) setIsMatchesRefreshing(false);
        return;
      }
      if (isMatchesFetchingRef.current) return;
      isMatchesFetchingRef.current = true;
      if (isEffectActive) setIsMatchesRefreshing(true);
      let gotMatches = false;
      try {
        const timeoutSignal = AbortSignal.timeout(12000);
        const signal =
          typeof AbortSignal.any === "function"
            ? AbortSignal.any([abortController.signal, timeoutSignal])
            : abortController.signal;

        const isColdStartEmpty = liveMatchesRef.current.length === 0;
        const res = await fetch("/api/live-football/matches", {
          ...(isColdStartEmpty || forceNoStore ? { cache: "no-store" as const } : {}),
          signal,
        });
        lastFetchedMatchesTimeRef.current = Date.now();
        if (res.ok) {
          const json = await res.json();
          if (
            isEffectActive &&
            json.status &&
            Array.isArray(json.data?.matches) &&
            json.data.matches.length > 0
          ) {
            gotMatches = true;
            staleFallbackMatchesRef.current = [];
            setLiveMatches(json.data.matches);
          }
        }
      } catch {
        // Chỉ khôi phục snapshot cũ nếu fetch thất bại do lỗi mạng và hiện không có trận nào hiển thị
        if (
          isEffectActive &&
          liveMatchesRef.current.length === 0 &&
          staleFallbackMatchesRef.current.length > 0
        ) {
          setLiveMatches(staleFallbackMatchesRef.current);
        }
      } finally {
        isMatchesFetchingRef.current = false;
        const shouldRetryColdStart =
          isEffectActive &&
          !abortController.signal.aborted &&
          !gotMatches &&
          liveMatchesRef.current.length === 0 &&
          retryAttempt < 1;

        if (shouldRetryColdStart) {
          emptyRetryTimer = setTimeout(() => {
            if (isEffectActive) {
              void refreshMatches(retryAttempt + 1, forceNoStore);
            }
          }, 1500);
        } else if (isEffectActive) {
          setIsMatchesRefreshing(false);
        }
      }
    };

    wasActiveMatchesRef.current = true;

    const latestFetchedIso =
      lastFetchedMatchesTimeRef.current > 0
        ? new Date(lastFetchedMatchesTimeRef.current).toISOString()
        : initialUpdatedAtRef.current;

    const needsImmediateRefresh = shouldRefreshLiveMatchesOnMount({
      matches: liveMatchesRef.current,
      updatedAt: latestFetchedIso,
    });

    const matchesPollIntervalMs = isTheaterMode ? 15 * 60 * 1000 : 10 * 60 * 1000;

    if (needsImmediateRefresh) {
      // Tránh nháy hiển thị danh sách trận cũ từ Router Cache/ISR trong lúc đang tải danh sách mới
      if (liveMatchesRef.current.length > 0) {
        staleFallbackMatchesRef.current = liveMatchesRef.current;
        setLiveMatches([]);
      }
      setIsMatchesRefreshing(true);
      void refreshMatches(0, true);
    } else {
      setIsMatchesRefreshing(false);
    }

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshMatches(0);
    }, matchesPollIntervalMs);

    const handleReturnRefresh = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const nowMs = Date.now();
      const lastMs = lastFetchedMatchesTimeRef.current;
      if (shouldRefreshOnTabFocus(lastMs, matchesPollIntervalMs, nowMs)) {
        // Nếu người dùng quay lại tab/bfcache sau khi dữ liệu đã cũ (> LIVE_MATCHES_MAX_SSR_AGE_MS), ẩn trận cũ trong lúc tải mới
        if (lastMs <= 0 || nowMs - lastMs > LIVE_MATCHES_MAX_SSR_AGE_MS) {
          if (liveMatchesRef.current.length > 0) {
            staleFallbackMatchesRef.current = liveMatchesRef.current;
            setLiveMatches([]);
          }
          if (isEffectActive) setIsMatchesRefreshing(true);
        }
        void refreshMatches(0, true);
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        handleReturnRefresh();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleReturnRefresh);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", handlePageShow);
      window.addEventListener("focus", handleReturnRefresh);
    }

    return () => {
      isEffectActive = false;
      abortController.abort();
      if (emptyRetryTimer) clearTimeout(emptyRetryTimer);
      clearInterval(interval);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleReturnRefresh);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("pageshow", handlePageShow);
        window.removeEventListener("focus", handleReturnRefresh);
      }
    };
  }, [isActive, isTheaterMode]);

  const [scoresMap, setScoresMap] = useState<Record<string, LiveMatchScore>>(
    () => {
      const initialMap: Record<string, LiveMatchScore> = {
        ...(initialScores || {}),
      };
      for (const m of initialMatches) {
        if (m.score && !initialMap[m.id]) {
          initialMap[m.id] = m.score;
        }
      }
      return initialMap;
    },
  );

  // Khôi phục an toàn từ sessionStorage sau khi component đã mount (tránh hydration mismatch giữa server và client)
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("nanaflix_live_scores_cache");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          const nowTs = Date.now();
          setScoresMap((prev) => {
            const next: Record<string, LiveMatchScore> = { ...prev };
            for (const [id, cachedRaw] of Object.entries(parsed as Record<string, LiveMatchScore>)) {
              if (!cachedRaw || typeof cachedRaw !== "object") continue;
              const prevEntry = prev[id];
              const cachedTs = cachedRaw.updatedAt ? Date.parse(cachedRaw.updatedAt) : NaN;
              const isFreshCache = !Number.isNaN(cachedTs) && nowTs - cachedTs < 15 * 60 * 1000;
              if (!prevEntry) {
                next[id] = cachedRaw;
              } else if (isFreshCache && prevEntry.eventId === cachedRaw.eventId && prevEntry.status === "live") {
                next[id] = mergeMonotonicScore(cachedRaw, prevEntry);
              }
            }
            return next;
          });
        }
      }
    } catch {}
  }, []);

  const scoresMapRef = useRef(scoresMap);
  scoresMapRef.current = scoresMap;

  const syncMatchScoreFromSummary = useCallback(
    (matchId: string, summary: NormalizedMatchSummary) => {
      if (!matchId || !summary) return;
      setScoresMap((prev) => {
        const existing = prev[matchId] || liveMatchesRef.current.find((m) => m.id === matchId)?.score;
        if (existing?.eventId && summary.eventId && existing.eventId !== summary.eventId) {
          return prev;
        }
        const homeVal =
          typeof summary.homeTeam?.score === "number"
            ? summary.homeTeam.score
            : existing?.homeScore ?? 0;
        const awayVal =
          typeof summary.awayTeam?.score === "number"
            ? summary.awayTeam.score
            : existing?.awayScore ?? 0;
        const isReversed = existing?.isReversed ?? false;
        const nextStatus =
          summary.status === "finished" || existing?.status === "finished"
            ? "finished"
            : summary.status;
        const nextClock =
          nextStatus === "finished"
            ? "FT"
            : pickFresherMatchClock(existing?.displayClock, summary.displayClock) || undefined;

        const nextScore: LiveMatchScore = {
          ...(existing || {}),
          eventId: summary.eventId || existing?.eventId || "",
          leagueSlug: summary.leagueSlug || existing?.leagueSlug || "",
          team1Score: isReversed ? Math.max(existing?.team1Score ?? 0, awayVal) : Math.max(existing?.team1Score ?? 0, homeVal),
          team2Score: isReversed ? Math.max(existing?.team2Score ?? 0, homeVal) : Math.max(existing?.team2Score ?? 0, awayVal),
          homeScore: Math.max(existing?.homeScore ?? 0, homeVal),
          awayScore: Math.max(existing?.awayScore ?? 0, awayVal),
          team1Logo: (isReversed ? summary.awayTeam?.logo : summary.homeTeam?.logo) || existing?.team1Logo,
          team2Logo: (isReversed ? summary.homeTeam?.logo : summary.awayTeam?.logo) || existing?.team2Logo,
          isReversed,
          status: nextStatus,
          displayClock: nextClock,
          statusDetail: summary.statusText || existing?.statusDetail,
          kickoffTime: existing?.kickoffTime,
          updatedAt: summary.updatedAt || new Date().toISOString(),
        };

        const nextMap = { ...prev, [matchId]: nextScore };
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem("nanaflix_live_scores_cache", JSON.stringify(nextMap));
          } catch {}
        }
        return nextMap;
      });
    },
    [],
  );

  // Đồng hồ cập nhật sau mount phục vụ phân loại cửa sổ thời gian trước kickoff
  const [now, setNow] = useState<number>(0);
  useEffect(() => {
    if (!isActive) return;
    setNow(Date.now());
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setNow(Date.now());
    }, 60_000);
    const handleVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        setNow(Date.now());
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isActive]);

  // Theo dõi mọi trận bóng đá có dữ liệu ESPN (cả 16 giải lớn lẫn các giải toàn cầu như bol.1, arg.1... trong scorepanel)
  const hasScoreboardMatchesToday = useMemo(() => {
    return liveMatches.some(
      (m) =>
        !m.isEvent &&
        (!m.sport || m.sport === "football") &&
        (isVerifiedScoreboardMatch(m) ||
          Boolean((scoresMap[m.id] || m.score)?.leagueSlug) ||
          m.timeline === "live"),
    );
  }, [liveMatches, scoresMap]);

  // Kiểm tra xem hiện tại có trận nào đang LIVE hoặc trong khung giờ thi đấu (10m trước kickoff -> 2.5h sau kickoff)
  const hasActiveScoreboardMatches = useMemo(() => {
    if (Object.values(scoresMap).some((s) => s.status === "live")) {
      return true;
    }

    const currentTs = now > 0 ? now : Date.now();

    return liveMatches.some((m) => {
      if (m.isEvent || (m.sport && m.sport !== "football")) return false;
      const score = scoresMap[m.id] || m.score;
      const isTrackable =
        isVerifiedScoreboardMatch(m) ||
        Boolean(score?.leagueSlug) ||
        m.timeline === "live";
      if (!isTrackable) return false;

      // 1. Luồng stream đã gắn mác Live
      if (m.timeline === "live") return true;

      // 2. Điểm số có trạng thái Live
      if (score?.status === "live") return true;

      // 3. Khung giờ bóng lăn: từ 10 phút trước kickoff tới 2.5 tiếng sau kickoff
      if (m.timestamp && m.timestamp > 0 && m.timestamp !== Number.MAX_SAFE_INTEGER) {
        const diffMs = m.timestamp - currentTs;
        if (diffMs <= 10 * 60 * 1000 && diffMs >= -2.5 * 60 * 60 * 1000) {
          if (score?.status === "finished" || m.timeline === "finished") {
            return false;
          }
          return true;
        }
      }

      return false;
    });
  }, [liveMatches, scoresMap, now]);

  const isScoresFetchingRef = useRef(false);
  const wasActiveScoresRef = useRef(isActive);
  const lastFetchedScoresTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!isActive) {
      wasActiveScoresRef.current = false;
      return;
    }

    let isEffectActive = true;
    const abortController = new AbortController();

    const fetchScores = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (isScoresFetchingRef.current) return;
      const currentMatches = liveMatchesRef.current;
      if (!currentMatches || currentMatches.length === 0) return;
      isScoresFetchingRef.current = true;
      try {
        // 1. Gọi trực tiếp ESPN CDN từ Client Browser (0ms CPU Vercel, bảo vệ 100% quota 4 giờ)
        const activeSlugs = extractActiveLeagueSlugs(currentMatches, scoresMapRef.current);
        const needsScorepanelFallback = currentMatches.some(
          (m) =>
            !m.isEvent &&
            (!m.sport || m.sport === "football") &&
            m.timeline === "live" &&
            !isVerifiedScoreboardMatch(m) &&
            !(scoresMapRef.current[m.id] || m.score)?.leagueSlug,
        );

        const [directEvents, scorepanelEvents] = await Promise.all([
          activeSlugs.length > 0 ? fetchDirectScoreboardEvents(activeSlugs) : Promise.resolve([]),
          needsScorepanelFallback ? fetchDirectScorepanelEvents() : Promise.resolve([]),
        ]);

        const mergedEventsMap = new Map(directEvents.map((ev) => [ev.id, ev]));
        for (const ev of scorepanelEvents) {
          if (!mergedEventsMap.has(ev.id)) mergedEventsMap.set(ev.id, ev);
        }
        const combinedEvents = Array.from(mergedEventsMap.values());

        if (combinedEvents.length > 0 && currentMatches.length > 0) {
          const directScores = buildScoresMap(currentMatches, combinedEvents);
          if (isEffectActive && Object.keys(directScores).length > 0) {
            lastFetchedScoresTimeRef.current = Date.now();
            setScoresMap((prev) => {
              const next: Record<string, LiveMatchScore> = { ...prev };
              for (const [id, incoming] of Object.entries(directScores)) {
                next[id] = mergeMonotonicScore(prev[id], incoming);
              }
              if (typeof window !== "undefined") {
                try {
                  sessionStorage.setItem("nanaflix_live_scores_cache", JSON.stringify(next));
                } catch {}
              }
              return next;
            });
            return;
          }
        }
        lastFetchedScoresTimeRef.current = Date.now();
      } catch {
        // Giữ nguyên dữ liệu cũ nếu fetch thất bại hoặc bị hủy
      } finally {
        isScoresFetchingRef.current = false;
      }
    };

    // Khi có trận giải lớn đang Live:
    // - Bình thường ngoài danh sách: 30s.
    // - Khi đang mở Player xem trận đấu (isTheaterMode): giãn ra 90s vì trận đang xem đã được MatchCenter cập nhật riêng, tiết kiệm tối đa CPU Vercel.
    // Khi hôm nay có trận giải lớn nhưng CHƯA ĐÁ / ĐÃ XONG: polling 60s để nhận diện ngay khi bóng lăn.
    // Khi hôm nay HOÀN TOÀN KHÔNG CÓ trận giải lớn nào: TẮT HẲN polling (null).
    const livePollInterval = isTheaterMode ? 90_000 : 30_000;
    const pollIntervalMs = hasActiveScoreboardMatches
      ? livePollInterval
      : hasScoreboardMatchesToday
        ? 60_000
        : null;

    const isFirstMount = lastFetchedScoresTimeRef.current === 0;
    const isReturningFromInactive = !wasActiveScoresRef.current;
    wasActiveScoresRef.current = true;

    // Luôn fetch ngay khi component mount lần đầu HOẶC khi tab quay lại từ inactive (nếu hôm nay có trận giải lớn)
    if ((isFirstMount || isReturningFromInactive) && hasScoreboardMatchesToday) {
      fetchScores();
    }

    let interval: NodeJS.Timeout | null = null;
    if (pollIntervalMs !== null) {
      interval = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) return;
        fetchScores();
      }, pollIntervalMs);
    }

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        if (!hasScoreboardMatchesToday) return;
        const cooldown = hasActiveScoreboardMatches ? (isTheaterMode ? 30_000 : 10_000) : 300_000;
        if (
          shouldRefreshOnTabFocus(
            lastFetchedScoresTimeRef.current,
            cooldown,
          )
        ) {
          fetchScores();
        }
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      isEffectActive = false;
      abortController.abort();
      if (interval) clearInterval(interval);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [isActive, hasActiveScoreboardMatches, hasScoreboardMatchesToday, isTheaterMode]);

  return {
    liveMatches,
    scoresMap,
    now,
    isMatchesRefreshing,
    syncMatchScoreFromSummary,
  };
}

