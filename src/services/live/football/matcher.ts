import {
  getTeamAsset,
  normalizeTeamKey,
} from "@/data/live/teamAssets";
import { LiveMatchScore, LiveScoreboardEvent } from "./types";
import { formatKickoffTime } from "./liveStatus";
import { isSingleTeamMatching } from "./matchMatcher";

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

/**
 * Kiểm tra xem hai tên đội bóng có đại diện cho cùng một đội hay không:
 * 1. Tra cứu qua từ điển tài sản đội bóng đã xác minh (teamAssets - ESPN canonical name)
 * 2. So khớp khóa chuẩn hóa (không dấu, viết thường, bỏ tiền tố CLB/FC)
 * 3. Chống hoàn toàn việc nhận nhầm các đội cùng thành phố/tên gần giống (vd: Man Utd vs Man City, Real Madrid vs Real Sociedad)
 */
export function isSameTeam(nameA: string, nameB: string): boolean {
  if (!nameA || !nameB) return false;
  const cleanA = cleanRawTeamString(nameA);
  const cleanB = cleanRawTeamString(nameB);
  if (!cleanA || !cleanB) return false;

  // 0. Guard tuyệt đối: Không bao giờ ghép đội trẻ / đội dự bị (U15 - U23, Youth...) với đội 1 Senior
  if (getTeamAgeCategory(cleanA) !== getTeamAgeCategory(cleanB)) {
    return false;
  }

  // 1. So khớp qua Canonical Asset trong teamAssets
  const assetA = getTeamAsset(cleanA) || getTeamAsset(nameA);
  const assetB = getTeamAsset(cleanB) || getTeamAsset(nameB);

  if (assetA && assetB && assetA.name.toLowerCase() === assetB.name.toLowerCase()) {
    return true;
  }

  // 2. So khớp theo Key chuẩn hóa (đã lọc tiền tố fc, ac, clb...)
  const keyA = normalizeTeamKey(cleanA);
  const keyB = normalizeTeamKey(cleanB);
  if (keyA && keyB && keyA === keyB) {
    return true;
  }

  // 3. Đối chiếu chéo giữa Canonical Asset và Key chuẩn hóa
  if (assetA && keyB) {
    const assetCanonicalKey = normalizeTeamKey(assetA.name);
    if (assetCanonicalKey === keyB) return true;
  }
  if (assetB && keyA) {
    const assetCanonicalKey = normalizeTeamKey(assetB.name);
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

  const candidates: Candidate[] = [];

  for (const ev of events) {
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

    const hasReliableFixtureTs = Boolean(
      fixture.timestamp &&
      fixture.timestamp > 0 &&
      fixture.timestamp !== Number.MAX_SAFE_INTEGER
    );

    if (directMatch || reversedMatch) {
      let timeDiffMs = 0;
      if (hasReliableFixtureTs && ev.date) {
        const evTime = Date.parse(ev.date);
        if (!isNaN(evTime)) {
          timeDiffMs = Math.abs(fixture.timestamp! - evTime);
        }
      }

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

  const hasReliableFixtureTs = Boolean(
    fixture.timestamp &&
    fixture.timestamp > 0 &&
    fixture.timestamp !== Number.MAX_SAFE_INTEGER
  );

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
