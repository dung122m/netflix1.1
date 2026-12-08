"use client";

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Radio } from "lucide-react";
import type {
  FootballMatch,
  LiveFootballData,
} from "@/services/live/football/service";
import { clearProbeQueue } from "@/services/live/football/clientSourceProbe";
import { toCanonicalSourceUrl } from "@/services/live/shared/streamUrlHelper";
import type {
  LiveMatchScore,
  NormalizedMatchSummary,
} from "@/services/live/football/types";
import { mergeNormalizedSummaries } from "@/services/live/football/matchCenterRealtime";
import { resolveCanonicalTournament } from "@/services/live/football/canonicalLeagues";
import { useLiveScoresRealtime } from "./hooks/useLiveScoresRealtime";
import { useLiveFootballFilters } from "./hooks/useLiveFootballFilters";
import { LiveFilterCommandBar } from "./LiveFilterCommandBar";
import { LiveMatchGroupsList } from "./LiveMatchGroupsList";
import type { LiveTheaterWatchViewProps } from "./LiveTheaterWatchView";

const LiveTheaterWatchView = dynamic<LiveTheaterWatchViewProps>(
  () => import("./LiveTheaterWatchView").then((mod) => mod.LiveTheaterWatchView),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-4 animate-pulse" aria-label="Đang tải khu vực xem trực tiếp">
        <div className="h-8 w-44 rounded-full bg-zinc-900/80" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 space-y-4">
            <div className="w-full aspect-video bg-zinc-950 rounded-2xl sm:rounded-3xl" />
            <div className="h-44 bg-zinc-900/60 rounded-2xl" />
          </div>
          <div className="lg:col-span-4 h-[420px] bg-zinc-900/60 rounded-2xl hidden lg:block" />
        </div>
      </div>
    ),
  },
);

export interface LiveFootballClientProps {
  initialData: LiveFootballData;
  initialScores?: Record<string, LiveMatchScore> | null;
  hideHeader?: boolean;
  isActive?: boolean;
  selectedSport?: string;
  onSportChange?: (sport: string) => void;
  onMatchesCountChange?: (count: number) => void;
  onMatchSelectedChange?: (hasMatch: boolean) => void;
}

/**
 * Top-level client orchestrator for the Live Sports hub: coordinates realtime
 * match/score polling, URL/filter state, Theater Watch mode, and match discovery.
 */
export function LiveFootballClient({
  initialData,
  initialScores,
  hideHeader = false,
  isActive = true,
  selectedSport,
  onSportChange,
  onMatchesCountChange,
  onMatchSelectedChange,
}: LiveFootballClientProps) {
  const searchParams = useSearchParams();

  const initialMatch = useMemo(() => {
    const matchParam = searchParams.get("match");
    if (matchParam) {
      // 1. Khớp chính xác ID
      const exact = initialData.matches.find((m) => m.id === matchParam);
      if (exact) return exact;

      // 2. Khớp theo tiền tố ID bỏ phần đuôi thời gian (vd: URL mang _07000211 nhưng nguồn stream đổi thành _07250211)
      const paramBase = matchParam.replace(/_\d{6,10}$/, "");
      if (paramBase && paramBase.length > 8) {
        const fuzzy = initialData.matches.find((m) => m.id.startsWith(paramBase));
        if (fuzzy) return fuzzy;
      }

      // 3. Khớp theo tiêu đề trận đấu
      const found = initialData.matches.find((m) =>
        m.title.toLowerCase().includes(matchParam.toLowerCase()),
      );
      if (found) return found;
    }
    return null;
  }, [initialData.matches, searchParams]);

  const hasUserSelectedRef = useRef(false);
  const [selectedMatch, setSelectedMatch] = useState<FootballMatch | null>(initialMatch);

  const { liveMatches, scoresMap, now, isMatchesRefreshing, syncMatchScoreFromSummary } =
    useLiveScoresRealtime({
      initialMatches: initialData.matches,
      initialUpdatedAt: initialData.updatedAt,
      initialScores,
      isActive,
      isTheaterMode: Boolean(selectedMatch),
    });

  const [sidePanelTab, setSidePanelTab] = useState<"timeline" | "matches">("matches");
  // Khởi tạo null ban đầu để đảm bảo SSR và Client Hydration đồng nhất 100% (tránh Hydration failed)
  const [matchSummary, setMatchSummary] = useState<NormalizedMatchSummary | null>(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState<boolean>(false);
  const matchSummaryMemoryRef = useRef<Map<string, NormalizedMatchSummary>>(new Map());

  const handleSummaryChange = useCallback(
    (newSummary: NormalizedMatchSummary | null) => {
      if (!newSummary) {
        return;
      }
      setMatchSummary((prev) => {
        const merged =
          !prev || prev.eventId !== newSummary.eventId
            ? newSummary
            : mergeNormalizedSummaries(prev, newSummary);

        if (selectedMatch?.id) {
          matchSummaryMemoryRef.current.set(selectedMatch.id, merged);
          if (typeof window !== "undefined") {
            try {
              sessionStorage.setItem(`nanaflix_summary_${selectedMatch.id}`, JSON.stringify(merged));
            } catch {}
          }
        }
        return merged;
      });
      if (selectedMatch?.id) {
        syncMatchScoreFromSummary(selectedMatch.id, newSummary);
      }
    },
    [selectedMatch?.id, syncMatchScoreFromSummary],
  );

  // Tra cứu tỷ số và định danh sự kiện livescore cho trận đang chọn (hỗ trợ fallback nếu ID bị đổi đuôi thời gian hoặc tìm theo cặp đội)
  const currentMatchScore = useMemo(() => {
    if (!selectedMatch) return null;
    if (scoresMap[selectedMatch.id]) return scoresMap[selectedMatch.id];
    if (selectedMatch.score) return selectedMatch.score;
    const baseId = selectedMatch.id.replace(/_\d{6,10}$/, "");
    if (baseId && baseId.length > 8) {
      const matchedKey = Object.keys(scoresMap).find((k) => k.startsWith(baseId));
      if (matchedKey) return scoresMap[matchedKey];
    }
    // Fallback: Tìm theo cặp tên hai đội để đảm bảo không bao giờ bị mất liên kết tỷ số khi reload
    const s1 = selectedMatch.team1?.toLowerCase().trim();
    const s2 = selectedMatch.team2?.toLowerCase().trim();
    if (s1 && s2) {
      for (const [id, score] of Object.entries(scoresMap)) {
        if (!score) continue;
        const target = liveMatches.find((m) => m.id === id);
        if (
          target &&
          target.team1?.toLowerCase().trim() === s1 &&
          target.team2?.toLowerCase().trim() === s2
        ) {
          return score;
        }
      }
    }
    return null;
  }, [selectedMatch, scoresMap, liveMatches]);

  // Tên giải đấu chuẩn hóa của trận đang chọn cho thanh điều hướng
  const selectedMatchTournament = useMemo(() => {
    if (!selectedMatch) return "";
    return (
      resolveCanonicalTournament({
        tournament: selectedMatch.tournament,
        title: selectedMatch.title,
        sport: selectedMatch.sport,
        team1: selectedMatch.team1,
        team2: selectedMatch.team2,
        category: selectedMatch.category,
        gender: selectedMatch.gender,
        score: currentMatchScore,
      }) ||
      selectedMatch.tournament ||
      "Trực tiếp"
    );
  }, [selectedMatch, currentMatchScore]);

  const lastMatchIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedMatch?.id !== lastMatchIdRef.current) {
      lastMatchIdRef.current = selectedMatch?.id || null;
      let cached = selectedMatch?.id
        ? matchSummaryMemoryRef.current.get(selectedMatch.id)
        : null;
      if (!cached && typeof window !== "undefined" && selectedMatch?.id) {
        try {
          const saved = sessionStorage.getItem(`nanaflix_summary_${selectedMatch.id}`);
          if (saved) {
            cached = JSON.parse(saved);
          }
        } catch {}
      }
      if (cached) {
        setMatchSummary(cached);
        setIsSummaryLoading(false);
      } else {
        setMatchSummary(null);
        setIsSummaryLoading(
          Boolean(currentMatchScore?.eventId && currentMatchScore?.leagueSlug),
        );
      }
    }
  }, [selectedMatch?.id, currentMatchScore?.eventId, currentMatchScore?.leagueSlug]);

  // Fail-safe chống kẹt spinner loading diễn biến nếu upstream chậm hoặc mạng lỗi
  useEffect(() => {
    if (!isSummaryLoading) return;
    const timer = setTimeout(() => {
      setIsSummaryLoading(false);
    }, 8000);
    return () => clearTimeout(timer);
  }, [isSummaryLoading]);

  const hasTimelineEvents = Boolean(
    (matchSummary?.events && matchSummary.events.length > 0) ||
      (matchSummary?.commentary && matchSummary.commentary.length > 0) ||
      (matchSummary?.stats && matchSummary.stats.length > 0),
  );
  const prevMatchIdRef = useRef<string | null>(null);
  const prevHasEventsRef = useRef<boolean>(false);

  // Quản lý tab side panel: Trận không có dữ liệu diễn biến thì mặc định mở 'Đổi trận', có dữ liệu mới mở 'Diễn biến'
  useEffect(() => {
    const isNewMatch = prevMatchIdRef.current !== selectedMatch?.id;
    const justReceivedEvents = !prevHasEventsRef.current && hasTimelineEvents;

    prevMatchIdRef.current = selectedMatch?.id || null;
    prevHasEventsRef.current = hasTimelineEvents;

    if (isNewMatch) {
      setSidePanelTab(hasTimelineEvents ? "timeline" : "matches");
    } else if (justReceivedEvents) {
      setSidePanelTab("timeline");
    } else if (!hasTimelineEvents) {
      setSidePanelTab("matches");
    }
  }, [hasTimelineEvents, selectedMatch?.id]);

  // Đồng bộ trạng thái xem trận lên LiveHubClient để bật/tắt Cinema Mode
  useEffect(() => {
    onMatchSelectedChange?.(Boolean(selectedMatch));
  }, [selectedMatch, onMatchSelectedChange]);

  // Khôi phục trận đấu khi URL có param ?match= (nếu không có, giữ null để vào thẳng Match Discovery)
  useEffect(() => {
    if (hasUserSelectedRef.current) return;
    if (initialMatch) {
      setSelectedMatch(initialMatch);
    }
  }, [initialMatch]);

  // Đồng bộ selectedMatch với bản ghi mới nhất khi liveMatches cập nhật qua polling (không tự đổi trận khác)
  useEffect(() => {
    if (!selectedMatch) return;
    let updated = liveMatches.find((m) => m.id === selectedMatch.id);
    if (!updated) {
      const baseId = selectedMatch.id.replace(/_\d{6,10}$/, "");
      if (baseId && baseId.length > 8) {
        updated = liveMatches.find((m) => m.id.startsWith(baseId));
      }
    }
    if (!updated) return;

    const isServersChanged =
      (updated.servers?.length || 0) !== (selectedMatch.servers?.length || 0) ||
      updated.servers?.some(
        (s, i) =>
          toCanonicalSourceUrl(s.url) !==
            toCanonicalSourceUrl(selectedMatch.servers?.[i]?.url) ||
          s.name !== selectedMatch.servers?.[i]?.name,
      );

    const isMetadataChanged =
      updated.homeLogo !== selectedMatch.homeLogo ||
      updated.awayLogo !== selectedMatch.awayLogo ||
      updated.logo !== selectedMatch.logo ||
      updated.timeline !== selectedMatch.timeline ||
      updated.title !== selectedMatch.title ||
      updated.time !== selectedMatch.time;

    if (isServersChanged) {
      setSelectedMatch(updated);
    } else if (isMetadataChanged) {
      setSelectedMatch((prev) => {
        if (!prev || prev.id !== updated.id) return prev;
        return {
          ...updated,
          servers: prev.servers,
        };
      });
    }
  }, [liveMatches, selectedMatch]);

  const playerRef = useRef<HTMLDivElement>(null);
  const railContainerRef = useRef<HTMLDivElement>(null);
  const pendingScrollToPlayerRef = useRef<boolean>(false);

  // Cuộn mượt mà đưa người dùng về khu vực player khi chọn trận (cả Desktop & Mobile)
  const scrollToPlayerArea = useCallback(() => {
    if (typeof window === "undefined") return;
    requestAnimationFrame(() => {
      // Khi người dùng bấm vào 1 trận bất kỳ, luôn cuộn mượt về đỉnh trang (top: 0) để thấy đầy đủ Video Player
      if (window.scrollY > 10) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }, []);

  // Đồng bộ vị trí cuộn khi React đã mount player sau khi chọn trận
  useEffect(() => {
    if (!selectedMatch?.id || !pendingScrollToPlayerRef.current) return;
    pendingScrollToPlayerRef.current = false;
    const rafId = requestAnimationFrame(() => {
      scrollToPlayerArea();
    });

    // Timeout ngắn 80ms phòng ngừa layout re-render làm thay đổi chiều cao trang và trôi vị trí cuộn
    const timer = setTimeout(() => {
      if (typeof window !== "undefined" && window.scrollY > 10) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }, 80);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, [selectedMatch?.id, scrollToPlayerArea]);

  // Cân bằng chiều cao Side Panel chuẩn xác theo khung Video Player trên Desktop (>=1024px)
  const [sidePanelHeight, setSidePanelHeight] = useState<number | undefined>(
    undefined,
  );

  const handleVideoHeightChange = useCallback((height: number) => {
    if (
      typeof window !== "undefined" &&
      window.innerWidth >= 1024 &&
      height > 0
    ) {
      setSidePanelHeight(height);
    }
  }, []);

  const handlePopstateMatchFound = useCallback((match: FootballMatch | null) => {
    if (match) {
      setSelectedMatch(match);
      pendingScrollToPlayerRef.current = true;
    } else {
      setSelectedMatch(null);
    }
  }, []);

  const {
    selectedStatus,
    searchQuery,
    onlyFeatured,
    counts,
    filteredMatches,
    liveMatchesList,
    upcomingMatchesList,
    hasActiveFilters,
    updateUrl,
    handleStatusChange,
    handleSearchChange,
    handleFeaturedToggle,
    handleResetFilters,
  } = useLiveFootballFilters({
    liveMatches,
    scoresMap,
    now,
    selectedSport,
    onSportChange,
    onMatchesCountChange,
    onPopstateMatchFound: handlePopstateMatchFound,
  });

  const handleClosePlayer = useCallback(() => {
    hasUserSelectedRef.current = true;
    setSelectedMatch(null);
    updateUrl({ match: null }, false);
  }, [updateUrl]);

  // Tự động chuẩn hóa URL nếu URL mang ID cũ bị lệch đuôi thời gian so với ID thực tế
  useEffect(() => {
    if (!selectedMatch) return;
    const matchParam = searchParams.get("match");
    if (matchParam && matchParam !== selectedMatch.id) {
      const baseParam = matchParam.replace(/_\d{6,10}$/, "");
      if (
        baseParam &&
        baseParam.length > 8 &&
        selectedMatch.id.startsWith(baseParam)
      ) {
        updateUrl({ match: selectedMatch.id }, false);
      }
    }
  }, [selectedMatch, searchParams, updateUrl]);

  const scrollToActiveMatch = useCallback(
    (smooth = true) => {
      if (!railContainerRef.current || !selectedMatch?.id) return false;
      const container = railContainerRef.current;
      if (container.clientHeight === 0) return false;
      const targetCard = container.querySelector<HTMLElement>(
        `[data-match-id="${selectedMatch.id}"]`,
      );
      if (!targetCard || targetCard.clientHeight === 0) return false;

      const containerRect = container.getBoundingClientRect();
      const targetRect = targetCard.getBoundingClientRect();
      const relativeTop =
        targetRect.top - containerRect.top + container.scrollTop;

      // Tìm thanh tiêu đề dính (sticky header "Đang trực tiếp" hoặc "Sắp diễn ra")
      const sectionContainer =
        targetCard.closest(".space-y-1\\.5")?.parentElement ||
        targetCard.parentElement;
      const stickyHeader =
        sectionContainer?.querySelector<HTMLElement>(".sticky") ||
        container.querySelector<HTMLElement>(".sticky");
      const stickyHeaderHeight = stickyHeader ? stickyHeader.offsetHeight : 38;

      // Trừ đi chiều cao sticky header + khoảng đệm an toàn 10px để card không bao giờ bị tiêu đề dính che khuất
      const targetScrollTop = Math.max(
        0,
        relativeTop - stickyHeaderHeight - 10,
      );

      container.scrollTo({
        top: targetScrollTop,
        behavior: smooth ? "smooth" : "auto",
      });
      return true;
    },
    [selectedMatch?.id],
  );

  useEffect(() => {
    if (!selectedMatch?.id) return;

    let attempts = 0;
    const maxAttempts = 8;
    let timer: NodeJS.Timeout | null = null;

    const runScroll = () => {
      const scrolled = scrollToActiveMatch(true);
      if (!scrolled && attempts < maxAttempts) {
        attempts++;
        timer = setTimeout(runScroll, 100);
      }
    };

    timer = setTimeout(runScroll, 100);

    // Căn chỉnh lại vị trí sau 600ms khi ảnh logo và font chữ đã render xong
    const finalTimer = setTimeout(() => {
      scrollToActiveMatch(false);
    }, 600);

    return () => {
      if (timer) clearTimeout(timer);
      clearTimeout(finalTimer);
    };
  }, [selectedMatch?.id, filteredMatches.length, scrollToActiveMatch]);


  const handleSelectMatch = useCallback(
    (match: FootballMatch) => {
      hasUserSelectedRef.current = true;
      clearProbeQueue();
      setSelectedMatch(match);
      try {
        localStorage.setItem("nanaflix_live_match_id", match.id);
      } catch {}
      updateUrl({ match: match.id }, true);
      pendingScrollToPlayerRef.current = true;
      scrollToPlayerArea();
      if (window.innerWidth >= 1024) {
        setTimeout(() => scrollToActiveMatch(true), 50);
      }
    },
    [updateUrl, scrollToPlayerArea, scrollToActiveMatch],
  );

  return (
    <div
      className={
        hideHeader
          ? selectedMatch
            ? "space-y-2 sm:space-y-2.5"
            : "space-y-4"
          : "max-w-[1720px] mx-auto px-3 sm:px-6 lg:px-8 pt-20 pb-16 space-y-4"
      }
    >
      {/* TIÊU ĐỀ TRANG (CHỈ HIỆN KHI KHÔNG NHÚNG TRONG HUB) */}
      {!hideHeader && (
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-3">
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Radio className="w-5 h-5 text-netflix-red animate-pulse" />
            <span>Trực tiếp thể thao</span>
          </h1>
        </div>
      )}

      {/* KHU VỰC 1: SÂN CỎ TRỰC TIẾP & MATCH DISCOVERY / MATCH CENTER */}
      <div>
        <div className="space-y-6">
          {selectedMatch ? (
            <LiveTheaterWatchView
              selectedMatch={selectedMatch}
              selectedMatchTournament={selectedMatchTournament}
              currentMatchScore={currentMatchScore}
              matchSummary={matchSummary}
              isSummaryLoading={isSummaryLoading}
              hasTimelineEvents={hasTimelineEvents}
              sidePanelTab={sidePanelTab}
              onSidePanelTabChange={setSidePanelTab}
              sidePanelHeight={sidePanelHeight}
              filteredMatches={filteredMatches}
              liveMatchesList={liveMatchesList}
              upcomingMatchesList={upcomingMatchesList}
              scoresMap={scoresMap}
              searchQuery={searchQuery}
              onSearchChange={handleSearchChange}
              selectedStatus={selectedStatus}
              onStatusChange={handleStatusChange}
              counts={counts}
              isActive={isActive}
              playerHeaderRef={playerRef}
              railContainerRef={railContainerRef}
              onClosePlayer={handleClosePlayer}
              onSelectMatch={handleSelectMatch}
              onSummaryChange={handleSummaryChange}
              onLoadingChange={setIsSummaryLoading}
              onVideoHeightChange={handleVideoHeightChange}
            />
          ) : (
            <>
              <LiveFilterCommandBar
                selectedStatus={selectedStatus}
                onlyFeatured={onlyFeatured}
                searchQuery={searchQuery}
                filteredCount={filteredMatches.length}
                counts={counts}
                hasActiveFilters={hasActiveFilters}
                onStatusChange={handleStatusChange}
                onFeaturedToggle={handleFeaturedToggle}
                onSearchChange={handleSearchChange}
                onResetFilters={handleResetFilters}
              />
              <LiveMatchGroupsList
                liveMatchesList={liveMatchesList}
                upcomingMatchesList={upcomingMatchesList}
                filteredCount={filteredMatches.length}
                scoresMap={scoresMap}
                searchQuery={searchQuery}
                hasActiveFilters={hasActiveFilters}
                isLoading={isMatchesRefreshing}
                onSelectMatch={handleSelectMatch}
                onResetFilters={handleResetFilters}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
