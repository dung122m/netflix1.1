import {
  getTeamAsset,
  normalizeTeamKey,
} from "@/data/live/teamAssets";
import { LiveMatchScore, LiveScoreboardEvent } from "./types";
import { formatKickoffTime } from "./liveStatus";
import { isSingleTeamMatching } from "./matchMatcher";

const MEMO_LIMIT = 4000;
const assetMemo = new Map<string, ReturnType<typeof getTeamAsset>>();
const teamKeyMemo = new Map<string, string>();
const sameTeamPairMemo = new Map<string, boolean>();
const eventTimestampCache = new WeakMap<LiveScoreboardEvent, number>();

function getCachedTeamAsset(name: string): ReturnType<typeof getTeamAsset> {
  if (assetMemo.has(name)) return assetMemo.get(name) ?? null;
  const res = getTeamAsset(name);
  if (assetMemo.size >= MEMO_LIMIT) assetMemo.clear();
  assetMemo.set(name, res);
  return res;
}

function getCachedTeamKey(name: string): string {
  if (teamKeyMemo.has(name)) return teamKeyMemo.get(name)!;
  const res = normalizeTeamKey(name);
  if (teamKeyMemo.size >= MEMO_LIMIT) teamKeyMemo.clear();
  teamKeyMemo.set(name, res);
  return res;
}

function getEventTimestampMs(ev: LiveScoreboardEvent): number {
  const cached = eventTimestampCache.get(ev);
  if (cached !== undefined) return cached;
  const parsed = ev.date ? Date.parse(ev.date) : NaN;
  const ts = isNaN(parsed) ? 0 : parsed;
  eventTimestampCache.set(ev, ts);
  return ts;
}

/**
 * Làm sạch tên đội bóng thô:
 * - Loại bỏ dấu ba chấm cắt cụt ("...", "…")
 * - Loại bỏ khoảng trắng thừa và ký tự bao quanh
 */
export function cleanRawTeamString(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/[.…]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const YOUTH_AGE_GROUP_REGEX =
  /\b(?:u\s*(\d{1,2})|under[- ]?(\d{1,2})|sub[- ]?(\d{1,2})|youth|academy|reserves?|castilla|\bjong\b|\bii\b|\biii\b|\bb\b)\b/i;

function getTeamAgeCategory(name: string): string {
  const m = name.match(YOUTH_AGE_GROUP_REGEX);
  if (!m) return "senior";
  return (m[1] || m[2] || m[3] || m[0]).toLowerCase();
}

function computeIsSameTeam(nameA: string, nameB: string): boolean {
  const cleanA = cleanRawTeamString(nameA);
  const cleanB = cleanRawTeamString(nameB);
  if (!cleanA || !cleanB) return false;

  // 0. Guard tuyệt đối: Không bao giờ ghép đội trẻ / đội dự bị (U15 - U23, Youth...) với đội 1 Senior
  if (getTeamAgeCategory(cleanA) !== getTeamAgeCategory(cleanB)) {
    return false;
  }

  // 1. So khớp qua Canonical Asset trong teamAssets
  const assetA = getCachedTeamAsset(cleanA) || (cleanA !== nameA ? getCachedTeamAsset(nameA) : null);
  const assetB = getCachedTeamAsset(cleanB) || (cleanB !== nameB ? getCachedTeamAsset(nameB) : null);

  if (assetA && assetB && assetA.name.toLowerCase() === assetB.name.toLowerCase()) {
    return true;
  }

  // 2. So khớp theo Key chuẩn hóa (đã lọc tiền tố fc, ac, clb...)
  const keyA = getCachedTeamKey(cleanA);
  const keyB = getCachedTeamKey(cleanB);
  if (keyA && keyB && keyA === keyB) {
    return true;
  }

  // 3. Đối chiếu chéo giữa Canonical Asset và Key chuẩn hóa
  if (assetA && keyB) {
    const assetCanonicalKey = getCachedTeamKey(assetA.name);
    if (assetCanonicalKey === keyB) return true;
  }
  if (assetB && keyA) {
    const assetCanonicalKey = getCachedTeamKey(assetB.name);
    if (assetCanonicalKey === keyA) return true;
  }

  // 4. Nếu một bên là tên bị cắt ngắn (ít nhất 6 ký tự) nhưng khớp trọn vẹn phần đầu của bên kia
  // Ví dụ: "bournemout" vs "bournemouth", "wolverhampt" vs "wolverhampton"
  if (keyA && keyB) {
    const minLen = Math.min(keyA.length, keyB.length);
    if (minLen >= 8 && (keyA.startsWith(keyB) || keyB.startsWith(keyA))) {
      // Đảm bảo không nhầm Manchester (City vs United)
      const isDangerousCityPrefix =
        keyA.startsWith("manchester") ||
        keyB.startsWith("manchester") ||
        keyA.startsWith("real") ||
        keyB.startsWith("real") ||
        keyA.startsWith("atletico") ||
        keyB.startsWith("atletico") ||
        keyA.startsWith("inter") ||
        keyB.startsWith("inter") ||
        keyA.startsWith("milan") ||
        keyB.startsWith("milan");

      if (!isDangerousCityPrefix) {
        return true;
      }
    }
  }

  // 5. So khớp ngữ nghĩa tổng quát (viết tắt đầu từ như SJ Earthquakes <-> San Jose Earthquakes, Ath Bilbao <-> Athletic Club)
  return isSingleTeamMatching(cleanA, cleanB);
}

/**
 * Kiểm tra xem hai tên đội bóng có đại diện cho cùng một đội hay không:
 * 1. Tra cứu qua từ điển tài sản đội bóng đã xác minh (teamAssets - ESPN canonical name)
 * 2. So khớp khóa chuẩn hóa (không dấu, viết thường, bỏ tiền tố CLB/FC)
 * 3. Chống hoàn toàn việc nhận nhầm các đội cùng thành phố/tên gần giống (vd: Man Utd vs Man City, Real Madrid vs Real Sociedad)
 */
export function isSameTeam(nameA: string, nameB: string): boolean {
  if (!nameA || !nameB) return false;
  if (nameA === nameB) return true;
  const pairKey = nameA < nameB ? `${nameA}\0${nameB}` : `${nameB}\0${nameA}`;
  const cached = sameTeamPairMemo.get(pairKey);
  if (cached !== undefined) return cached;

  const result = computeIsSameTeam(nameA, nameB);
  if (sameTeamPairMemo.size >= MEMO_LIMIT * 2) sameTeamPairMemo.clear();
  sameTeamPairMemo.set(pairKey, result);
  return result;
}

/**
 * Ghép trận đấu từ nguồn M3U với sự kiện tương ứng từ livescore API
 */
export function matchFixtureToScore(
  fixture: {
    team1: string;
    team2: string;
    sport?: string;
    timestamp?: number;
  },
  events: LiveScoreboardEvent[],
): LiveMatchScore | null {
  if (!fixture.team1 || !fixture.team2 || !events || events.length === 0) {
    return null;
  }

  // Chỉ ghép tỷ số cho môn bóng đá
  if (fixture.sport && fixture.sport !== "football") {
    return null;
  }

  interface Candidate {
    event: LiveScoreboardEvent;
    isReversed: boolean;
    timeDiffMs: number;
  }

  const hasReliableFixtureTs = Boolean(
    fixture.timestamp &&
    fixture.timestamp > 0 &&
    fixture.timestamp !== Number.MAX_SAFE_INTEGER
  );
  const candidates: Candidate[] = [];

  for (const ev of events) {
    let timeDiffMs = 0;
    if (hasReliableFixtureTs) {
      const evTime = getEventTimestampMs(ev);
      if (evTime > 0) {
        timeDiffMs = Math.abs(fixture.timestamp! - evTime);
        // Lọc sớm ngay từ đầu nếu lệch > 36 giờ để tránh chạy so khớp chuỗi thừa thãi
        if (timeDiffMs > 36 * 60 * 60 * 1000) {
          continue;
        }
      }
    }

    const homeName = ev.homeTeam.name || ev.homeTeam.displayName;
    const awayName = ev.awayTeam.name || ev.awayTeam.displayName;

    // 1. Kiểm tra thứ tự trực tiếp (team1 là home, team2 là away)
    const directMatch =
      isSameTeam(fixture.team1, homeName) &&
      isSameTeam(fixture.team2, awayName);

    // 2. Kiểm tra thứ tự đảo chiều (team1 là away, team2 là home)
    const reversedMatch =
      !directMatch &&
      isSameTeam(fixture.team1, awayName) &&
      isSameTeam(fixture.team2, homeName);

    if (directMatch || reversedMatch) {
      candidates.push({
        event: ev,
        isReversed: reversedMatch,
        timeDiffMs,
      });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  // Nếu có nhiều hơn 1 ứng viên:
  if (candidates.length > 1) {
    // Nếu không có fixture.timestamp tin cậy để phân định -> kết quả mơ hồ, không tự đoán
    if (!hasReliableFixtureTs) {
      return null;
    }

    candidates.sort((a, b) => a.timeDiffMs - b.timeDiffMs);

    // Nếu 2 ứng viên có khoảng cách thời gian quá gần nhau (< 2 giờ) -> mơ hồ, từ chối ghép
    if (Math.abs(candidates[1].timeDiffMs - candidates[0].timeDiffMs) < 2 * 60 * 60 * 1000) {
      return null;
    }
  }

  const chosenCandidate = candidates[0];
  // Nếu có timestamp đáng tin cậy mà độ lệch thời gian quá lớn (> 36h) -> không đủ tin cậy để ghép
  if (hasReliableFixtureTs && chosenCandidate.timeDiffMs > 36 * 60 * 60 * 1000) {
    return null;
  }

  const { event: ev, isReversed } = chosenCandidate;

  const team1Score = isReversed ? ev.awayScore : ev.homeScore;
  const team2Score = isReversed ? ev.homeScore : ev.awayScore;
  const team1Logo = isReversed ? ev.awayTeam.logo : ev.homeTeam.logo;
  const team2Logo = isReversed ? ev.homeTeam.logo : ev.awayTeam.logo;

  const evTime = ev.date ? Date.parse(ev.date) : NaN;
  const kickoffTimestamp = !isNaN(evTime) ? evTime : undefined;
  const kickoffTime = kickoffTimestamp ? formatKickoffTime(kickoffTimestamp) ?? undefined : undefined;

  return {
    eventId: ev.id,
    leagueSlug: ev.leagueSlug,
    leagueName: ev.leagueName,
    team1Score,
    team2Score,
    homeScore: ev.homeScore,
    awayScore: ev.awayScore,
    team1Logo: team1Logo || undefined,
    team2Logo: team2Logo || undefined,
    isReversed,
    status: ev.status,
    statusDetail: ev.statusDetail,
    displayClock: ev.displayClock,
    period: ev.period,
    kickoffIso: ev.date || undefined,
    kickoffTime,
    kickoffTimestamp,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Xây dựng map { [matchId]: LiveMatchScore } cho toàn bộ danh sách trận đấu
 */
export function buildScoresMap(
  matches: Array<{
    id: string;
    team1: string;
    team2: string;
    sport?: string;
    timestamp?: number;
  }>,
  events: LiveScoreboardEvent[],
): Record<string, LiveMatchScore> {
  const map: Record<string, LiveMatchScore> = {};
  if (!matches || matches.length === 0 || !events || events.length === 0) {
    return map;
  }

  for (const m of matches) {
    const score = matchFixtureToScore(m, events);
    if (score) {
      map[m.id] = score;
    }
  }

  return map;
}
