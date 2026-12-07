/**
 * espnDirectClient.ts
 * Gọi trực tiếp ESPN CDN từ Client Browser (Access-Control-Allow-Origin: *)
 * 
 * Lợi ích tối thượng:
 * 1. Tiêu thụ 0 giây CPU trên Vercel Serverless (Bảo vệ 100% hạn mức 4 giờ của bạn).
 * 2. Invocations trên Vercel cho livescore/summary = 0.
 * 3. Tốc độ cực nhanh (<100ms) nhờ mạng lưới Akamai CDN toàn cầu của ESPN.
 * 4. Tự động fallback về Vercel API nội bộ nếu mạng client bị lỗi.
 */

import { NormalizedMatchSummary, LiveScoreboardEvent } from "./types";
import { parseRawSummary } from "./footballScoreService";
import { LEAGUE_CANONICAL_MAP, resolveCanonicalTournament } from "./canonicalLeagues";

const ESPN_CDN_API_URL = "https://site.web.api.espn.com";
const FALLBACK_API_URL = process.env.NEXT_PUBLIC_LIVESCORE_API_URL || "https://worldcup26.ir";

// Map từ tên giải đấu chuẩn hóa (Tiếng Việt) sang ESPN leagueSlug
const TOURNAMENT_NAME_TO_SLUG: Record<string, string> = {};
for (const [slug, name] of Object.entries(LEAGUE_CANONICAL_MAP)) {
  TOURNAMENT_NAME_TO_SLUG[name.toLowerCase()] = slug;
}

function parseScore(val: unknown): number {
  if (val === undefined || val === null || val === "") return 0;
  const n = typeof val === "number" ? val : parseInt(String(val), 10);
  return isNaN(n) ? 0 : n;
}

function parseStatus(statusObj?: {
  type?: {
    name?: string;
    state?: string;
    description?: string;
    shortDetail?: string;
    detail?: string;
  };
  displayClock?: string;
}): {
  status: "live" | "finished" | "scheduled";
  statusText: string;
  statusDetail?: string;
  displayClock?: string;
} {
  const typeName = statusObj?.type?.name || "";
  const state = statusObj?.type?.state || "";
  const displayClock = statusObj?.displayClock || "";
  const detail = statusObj?.type?.shortDetail || statusObj?.type?.detail || "";

  if (
    state === "in" ||
    typeName === "STATUS_FIRST_HALF" ||
    typeName === "STATUS_SECOND_HALF" ||
    typeName === "STATUS_HALFTIME" ||
    typeName === "STATUS_EXTRA_TIME" ||
    typeName === "STATUS_SHOOTOUT"
  ) {
    return {
      status: "live",
      statusText: typeName === "STATUS_HALFTIME" ? "Nghỉ giữa hiệp" : displayClock || "Đang đá",
      statusDetail: detail || "Trực tiếp",
      displayClock,
    };
  }

  if (
    state === "post" ||
    typeName === "STATUS_FINAL" ||
    typeName === "STATUS_FULL_TIME" ||
    typeName === "STATUS_POSTPONED" ||
    typeName === "STATUS_CANCELLED"
  ) {
    return {
      status: "finished",
      statusText: typeName === "STATUS_POSTPONED" ? "Hoãn" : typeName === "STATUS_CANCELLED" ? "Hủy" : "FT",
      statusDetail: detail || "Kết thúc",
      displayClock: "",
    };
  }

  return {
    status: "scheduled",
    statusText: typeName || "SCHEDULED",
    statusDetail: detail || "Chưa đá",
    displayClock: "",
  };
}

/**
 * 1. Lấy chi tiết diễn biến & thống kê trực tiếp từ ESPN CDN (0ms CPU Vercel)
 */
export async function fetchDirectMatchSummary(
  leagueSlug: string,
  eventId: string,
): Promise<NormalizedMatchSummary | null> {
  const cleanLeague = (leagueSlug || "").trim();
  const cleanEvent = (eventId || "").trim();
  if (!cleanLeague || !cleanEvent) return null;

  const cacheBuster = `_t=${Date.now()}`;
  const candidateUrls = [
    `${ESPN_CDN_API_URL}/apis/site/v2/sports/soccer/${encodeURIComponent(cleanLeague)}/summary?event=${encodeURIComponent(cleanEvent)}&${cacheBuster}`,
    `${FALLBACK_API_URL}/get/soccer/${encodeURIComponent(cleanLeague)}/summary?event=${encodeURIComponent(cleanEvent)}`,
  ];

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(6000),
        headers: { Accept: "application/json" },
      });

      if (res.ok) {
        const raw = await res.json();
        if (raw && typeof raw === "object") {
          const normalized = parseRawSummary(cleanLeague, cleanEvent, raw);
          if (normalized) return normalized;
        }
      }
    } catch {
      // Thử tiếp nguồn dự phòng tiếp theo nếu lỗi mạng / CORS
    }
  }

  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeDirectScoreboardEvent(rawEvent: any, slug: string): LiveScoreboardEvent | null {
  if (!rawEvent || !rawEvent.id) return null;
  const comp = rawEvent.competitions?.[0];
  if (!comp || !Array.isArray(comp.competitors) || comp.competitors.length < 2) return null;

  const homeComp = comp.competitors.find((c: { homeAway?: string }) => c.homeAway === "home");
  const awayComp = comp.competitors.find((c: { homeAway?: string }) => c.homeAway === "away");
  if (!homeComp?.team || !awayComp?.team) return null;

  const homeScore = parseScore(homeComp.score);
  const awayScore = parseScore(awayComp.score);
  const { status, statusText, statusDetail, displayClock } = parseStatus(rawEvent.status);

  return {
    id: String(rawEvent.id),
    leagueSlug: slug,
    name: rawEvent.name || `${homeComp.team.name} vs ${awayComp.team.name}`,
    shortName: rawEvent.shortName,
    date: rawEvent.date || "",
    homeTeam: {
      id: String(homeComp.team.id || ""),
      name: homeComp.team.name || "",
      displayName: homeComp.team.displayName || homeComp.team.name || "",
      shortDisplayName: homeComp.team.shortDisplayName,
      abbreviation: homeComp.team.abbreviation,
    },
    awayTeam: {
      id: String(awayComp.team.id || ""),
      name: awayComp.team.name || "",
      displayName: awayComp.team.displayName || awayComp.team.name || "",
      shortDisplayName: awayComp.team.shortDisplayName,
      abbreviation: awayComp.team.abbreviation,
    },
    homeScore,
    awayScore,
    status,
    statusText,
    statusDetail,
    displayClock,
    period: rawEvent.status?.period,
  };
}

/**
 * 2. Lấy tỷ số trực tiếp các giải đang đá thẳng từ ESPN CDN (0ms CPU Vercel)
 */
export async function fetchDirectScoreboardEvents(
  leagueSlugs: string[],
): Promise<LiveScoreboardEvent[]> {
  if (!leagueSlugs || leagueSlugs.length === 0) return [];

  const uniqueSlugs = Array.from(new Set(leagueSlugs));
  const fetchPromises = uniqueSlugs.map(async (slug) => {
    const cacheBuster = `_t=${Date.now()}`;
    const candidateUrls = [
      `${ESPN_CDN_API_URL}/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/scoreboard?${cacheBuster}`,
      `${FALLBACK_API_URL}/get/soccer/${encodeURIComponent(slug)}/scoreboard`,
    ];

    for (const url of candidateUrls) {
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(6000),
          headers: { Accept: "application/json" },
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (!data || !Array.isArray(data.events)) continue;

        const events: LiveScoreboardEvent[] = [];
        for (const rawEvent of data.events) {
          const normalized = normalizeDirectScoreboardEvent(rawEvent, slug);
          if (normalized) events.push(normalized);
        }
        return events;
      } catch {
        // Thử tiếp URL dự phòng tiếp theo
      }
    }
    return [];
  });

  const results = await Promise.allSettled(fetchPromises);
  const allEvents: LiveScoreboardEvent[] = [];
  for (const r of results) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      allEvents.push(...r.value);
    }
  }
  return allEvents;
}

/**
 * 2B. Lấy danh sách tỷ số toàn cầu từ ESPN scorepanel (40+ giải VĐQG) thẳng trên Client Browser (0ms CPU Vercel)
 */
export async function fetchDirectScorepanelEvents(): Promise<LiveScoreboardEvent[]> {
  try {
    const res = await fetch(
      `${ESPN_CDN_API_URL}/apis/site/v2/sports/soccer/scorepanel?_t=${Date.now()}`,
      {
        signal: AbortSignal.timeout(6000),
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) return [];
    const data = await res.json();
    if (!data || !Array.isArray(data.scores)) return [];

    const events: LiveScoreboardEvent[] = [];
    for (const block of data.scores) {
      const league = Array.isArray(block?.leagues) ? block.leagues[0] : undefined;
      const slug = typeof league?.slug === "string" ? league.slug.trim() : "";
      if (!slug || !Array.isArray(block?.events)) continue;

      for (const rawEvent of block.events) {
        const normalized = normalizeDirectScoreboardEvent(rawEvent, slug);
        if (normalized) events.push(normalized);
      }
    }
    return events;
  } catch {
    return [];
  }
}

/**
 * 3. Trích xuất danh sách các giải đấu ESPN cần tra cứu từ danh sách trận đấu trên Nanaflix
 * (Bao gồm cả leagueSlug đã ghép từ SSR như bol.1, arg.1, bra.1...)
 */
export function extractActiveLeagueSlugs(
  matches: Array<{
    id?: string;
    tournament?: string;
    title?: string;
    sport?: string;
    team1?: string;
    team2?: string;
    score?: { leagueSlug?: string } | null;
  }>,
  scoresMap?: Record<string, { leagueSlug?: string } | null | undefined>,
): string[] {
  const slugs = new Set<string>();
  // Luôn luôn bao gồm giải Ngoại Hạng Anh nếu có trận đang phát
  slugs.add("eng.1");

  for (const m of matches) {
    if (m.sport && m.sport !== "football") continue;

    const mappedSlug = (m.id && scoresMap?.[m.id]?.leagueSlug) || m.score?.leagueSlug;
    if (mappedSlug && mappedSlug.trim()) {
      slugs.add(mappedSlug.trim());
    }

    const canonical = resolveCanonicalTournament({
      tournament: m.tournament,
      title: m.title,
      sport: m.sport,
      team1: m.team1,
      team2: m.team2,
    });
    if (canonical) {
      const slug = TOURNAMENT_NAME_TO_SLUG[canonical.toLowerCase()];
      if (slug) {
        slugs.add(slug);
      }
    }
  }

  return Array.from(slugs);
}
