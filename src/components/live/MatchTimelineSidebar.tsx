"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  MatchKeyEvent,
  MatchCommentaryItem,
  MatchStatItem,
} from "@/services/live/football/types";
import { Activity, RotateCw } from "lucide-react";

import {
  FotmobSoccerBallIcon,
  FotmobYellowCardIcon,
  FotmobRedCardIcon,
  FotmobSubSwapIcon,
} from "./icons/FotmobPitchIcons";

export interface MatchTimelineSidebarProps {
  events?: MatchKeyEvent[];
  commentary?: MatchCommentaryItem[];
  stats?: MatchStatItem[];
  homeTeamName: string;
  awayTeamName: string;
  homeTeamLogo?: string;
  awayTeamLogo?: string;
  isLive?: boolean;
  displayClock?: string;
  statusText?: string;
  loading?: boolean;
}

/**
 * Icon Quả bóng đá chuẩn FotMob chính hãng
 */
export function SoccerBallIcon({ className = "w-4 h-4" }: { className?: string }) {
  return <FotmobSoccerBallIcon className={className} />;
}

/**
 * Icon Hỏng phạt đền (Missed Penalty) chuẩn truyền hình thể thao quốc tế
 * Biểu tượng quả bóng kết hợp dấu X đỏ gạch chéo nhận diện tức thì
 */
export function MissedPenaltyIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <span className={`${className} shrink-0 relative inline-flex items-center justify-center`}>
      <SoccerBallIcon className="w-full h-full opacity-80" />
      {/* Dấu X đỏ sắc nét nổi bật đè lên bóng */}
      <svg
        viewBox="0 0 24 24"
        className="w-full h-full absolute inset-0 pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <line x1="4.5" y1="4.5" x2="19.5" y2="19.5" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="19.5" y1="4.5" x2="4.5" y2="19.5" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="5.5" y1="5.5" x2="18.5" y2="18.5" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="18.5" y1="5.5" x2="5.5" y2="18.5" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/**
 * Chuẩn hóa số phút thi đấu: loại bỏ triệt để dấu nháy đơn/kép dư thừa
 */
function formatEventMinute(raw?: string): string {
  if (!raw) return "•";
  const normalized = raw.trim().replace(/['’"“”\s]+$/g, "").trim();
  return normalized ? `${normalized}'` : "•";
}

/**
 * Trích xuất giá trị số phút để sắp xếp thời gian chính xác
 */
function parseMinuteNumber(raw?: string): number {
  if (!raw) return 0;
  const m = raw.match(/(\d+)(?:['’"“”\s]*\+(\d+))?/);
  if (!m) return 0;
  const base = parseInt(m[1], 10) || 0;
  const extra = parseInt(m[2], 10) || 0;
  return base * 100 + extra;
}

export type KeyEventType =
  | "goal"
  | "yellow-card"
  | "red-card"
  | "substitution"
  | "missed-penalty"
  | "other";

export interface CompactKeyEventDisplay {
  title: string;
  scoreTag?: string;
  subtitle?: string;
  teamLabel?: string;
  isHome: boolean;
}

const CARD_REASON_MAP: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bsecond yellow\b/i, label: "Thẻ vàng thứ 2" },
  { pattern: /\b(?:serious foul|bad foul|dangerous play|reckless)\b/i, label: "Lỗi nguy hiểm" },
  { pattern: /\bhand\s*ball\b/i, label: "Chạm tay" },
  { pattern: /\b(?:time\s*wasting|delaying)\b/i, label: "Câu giờ" },
  { pattern: /\b(?:dissent|argument|protest|unsporting)\b/i, label: "Phản ứng / Phi thể thao" },
  { pattern: /\b(?:violent|fighting|elbow|spitting|headbutt)\b/i, label: "Hành vi bạo lực" },
  { pattern: /\b(?:simulation|diving)\b/i, label: "Ngã vờ" },
  { pattern: /\bfoul\b/i, label: "Phạm lỗi" },
];

function extractGoalScoreTag(text: string): string | undefined {
  const m = text.match(/^(?:Goal!|Own Goal[^.]*\.)\s+.+?\s+(\d{1,2})\s*,\s+.+?\s+(\d{1,2})\./i);
  return m ? `${m[1]} - ${m[2]}` : undefined;
}

function extractAssistPlayer(text: string): string | undefined {
  const m = text.match(
    /\bAssisted by\s+([^.(,]+?)(?=\s+(?:with|following|from)\b|\.|,|$)/i
  );
  const name = m?.[1]?.trim();
  return name && name.length >= 2 ? name : undefined;
}

function extractPlayerFromCommentary(text: string): string | undefined {
  const withoutPrefix = text
    .replace(/^(?:Goal!|Own Goal[^.]*\.)\s*(?:.+?\s+\d{1,2}\s*,\s*.+?\s+\d{1,2}\.)?\s*/i, "")
    .replace(/^(?:Penalty saved\.|Penalty missed!?|Second yellow[^:]*:)\s*/i, "")
    .trim();
  const m = withoutPrefix.match(/^([^(.,]+?)\s*\(/);
  const name = m?.[1]?.trim();
  return name && name.length >= 2 && name.length <= 45 ? name : undefined;
}

function extractSubPlayers(text: string): { subIn?: string; subOut?: string } {
  const body = text.replace(/^Substitution,\s*.+?\.\s+(?=[^.]*\breplaces\b)/i, "").trim();
  const m = body.match(/([^(.,]+?)\s+replaces\s+([^.()]+?)(?=\s+because|\.|,|$)/i);
  return {
    subIn: m?.[1]?.trim() || undefined,
    subOut: m?.[2]?.trim() || undefined,
  };
}

function extractTeamFromCommentary(
  text: string,
  homeTeamName?: string,
  awayTeamName?: string
): { teamLabel?: string; isHome: boolean } {
  const norm = (s: string) => s.toLowerCase().replace(/\b(?:fc|cf|sc|ac)\b/g, "").trim();
  const subTeam = text.match(/^Substitution,\s*(.+?)\.\s+[^.]+\s+replaces\b/i)?.[1]?.trim();
  const parenTeam = text.match(/\(([^)]+)\)/)?.[1]?.trim();
  const candidate = subTeam || parenTeam || "";
  if (candidate && homeTeamName && awayTeamName) {
    const cNorm = norm(candidate);
    const hNorm = norm(homeTeamName);
    const aNorm = norm(awayTeamName);
    if (cNorm && hNorm && (cNorm.includes(hNorm) || hNorm.includes(cNorm))) {
      return { teamLabel: homeTeamName, isHome: true };
    }
    if (cNorm && aNorm && (cNorm.includes(aNorm) || aNorm.includes(cNorm))) {
      return { teamLabel: awayTeamName, isHome: false };
    }
  }
  return { teamLabel: candidate || undefined, isHome: false };
}

/**
 * Rút gọn dữ liệu sự kiện chính thức (bàn thắng, thẻ, thay người, hỏng pen) về chuẩn tối đa 2 dòng kiểu FotMob/SofaScore
 */
export function buildCompactKeyEventDisplay(params: {
  type: KeyEventType;
  event?: Partial<MatchKeyEvent>;
  rawText?: string;
  homeTeamName?: string;
  awayTeamName?: string;
}): CompactKeyEventDisplay {
  const { type, event, rawText = "", homeTeamName, awayTeamName } = params;
  const sourceText = rawText || event?.text || "";

  let isHome = event?.homeAway === "home";
  let teamLabel =
    event?.homeAway === "home"
      ? homeTeamName
      : event?.homeAway === "away"
        ? awayTeamName
        : undefined;

  if (!teamLabel && sourceText) {
    const parsedTeam = extractTeamFromCommentary(sourceText, homeTeamName, awayTeamName);
    teamLabel = parsedTeam.teamLabel;
    isHome = parsedTeam.isHome;
  }

  if (type === "goal") {
    const player = event?.playerName?.trim() || extractPlayerFromCommentary(sourceText) || "Bàn thắng";
    const scoreTag = extractGoalScoreTag(sourceText);
    const isOwnGoal = Boolean(event?.isOwnGoal) || /\bown goal\b/i.test(sourceText);
    const isPenalty =
      Boolean(event?.isPenalty) || /\b(?:converts the penalty|penalty goal)\b/i.test(sourceText);
    const assist = !isOwnGoal ? extractAssistPlayer(sourceText) : undefined;

    const detailParts: string[] = [];
    if (isOwnGoal) detailParts.push("Phản lưới");
    else if (isPenalty) detailParts.push("Phạt đền");
    if (assist) detailParts.push(`Kiến tạo: ${assist}`);

    return {
      title: player,
      scoreTag,
      subtitle: detailParts.join(" · ") || undefined,
      teamLabel,
      isHome,
    };
  }

  if (type === "yellow-card" || type === "red-card") {
    const fallbackLabel = type === "red-card" ? "Thẻ đỏ" : "Thẻ vàng";
    const player = event?.playerName?.trim() || extractPlayerFromCommentary(sourceText) || fallbackLabel;
    const reason =
      CARD_REASON_MAP.find((r) => r.pattern.test(sourceText))?.label || fallbackLabel;

    return {
      title: player,
      subtitle: reason,
      teamLabel,
      isHome,
    };
  }

  if (type === "substitution") {
    const fromText = sourceText ? extractSubPlayers(sourceText) : {};
    const subIn = event?.subInPlayer?.trim() || fromText.subIn;
    const subOut = event?.subOutPlayer?.trim() || fromText.subOut;

    return {
      title: subIn ? `Vào: ${subIn}` : "Thay người",
      subtitle: subOut ? `Ra: ${subOut}` : undefined,
      teamLabel,
      isHome,
    };
  }

  if (type === "missed-penalty") {
    const player = event?.playerName?.trim() || extractPlayerFromCommentary(sourceText) || "Hỏng phạt đền";
    let missDetail = "Hỏng phạt đền";
    if (/\bsaved\b|cản phá/i.test(sourceText)) missDetail = "Hỏng phạt đền · Thủ môn cản phá";
    else if (/\b(?:bar|post|crossbar|woodwork)\b|xà|cột/i.test(sourceText)) {
      missDetail = "Hỏng phạt đền · Trúng khung gỗ";
    }

    return {
      title: player,
      subtitle: missDetail,
      teamLabel,
      isHome,
    };
  }

  return {
    title: event?.playerName?.trim() || event?.typeText?.trim() || sourceText || "Sự kiện",
    subtitle: event?.playerName?.trim() ? event?.typeText?.trim() : undefined,
    teamLabel,
    isHome,
  };
}

const FREE_KICK_ZONE_MAP: Array<[RegExp, string]> = [
  [/\bin the defensive half\b/i, "bên phần sân nhà"],
  [/\bin the attacking half\b/i, "bên phần sân đối phương"],
  [/\bon the left wing\b/i, "ở cánh trái"],
  [/\bon the right wing\b/i, "ở cánh phải"],
];

function extractPassOriginSuffix(text: string): string {
  const passer = extractAssistPlayer(text);
  return passer ? ` từ đường chuyền của ${passer}` : "";
}

function extractScorePairSuffix(text: string): string {
  const m = text.match(/\s+.+?\s+(\d{1,2})\s*,\s+.+?\s+(\d{1,2})\.?$/);
  return m ? ` (${m[1]} - ${m[2]})` : "";
}

/**
 * Chuyển các mẫu câu bình luận Opta/ESPN tiếng Anh sang tiếng Việt ngắn gọn, đồng nhất toàn bộ timeline
 */
export function formatCommentaryText(rawText: string): string {
  const text = (rawText || "").trim();
  if (!text) return "";

  if (/^Lineups are announced/i.test(text)) {
    return "Đội hình ra sân đã được công bố, hai đội đang khởi động.";
  }
  if (/^First Half begins/i.test(text)) return "Hiệp 1 bắt đầu.";
  if (/^Second Half begins/i.test(text)) return `Hiệp 2 bắt đầu${extractScorePairSuffix(text)}.`;
  if (/^Extra Time First Half begins/i.test(text)) return "Hiệp phụ thứ nhất bắt đầu.";
  if (/^Extra Time Second Half begins/i.test(text)) return "Hiệp phụ thứ hai bắt đầu.";
  if (/^First Half ends/i.test(text)) return `Hết hiệp 1${extractScorePairSuffix(text)}.`;
  if (/^Second Half ends/i.test(text)) return `Hết hiệp 2${extractScorePairSuffix(text)}.`;
  if (/^Match ends/i.test(text)) return `Hết giờ${extractScorePairSuffix(text)}.`;

  const addedTime = text.match(/announced\s+(\d+)\s+minutes?\s+of\s+added\s+time/i);
  if (addedTime) return `Hiệp đấu có ${addedTime[1]} phút bù giờ.`;

  if (/^Delay over\b/i.test(text)) return "Trận đấu tiếp tục trở lại.";
  const delayInjury = text.match(/^Delay in match because of an injury\s+([^(]+)\(([^)]+)\)/i);
  if (delayInjury) return `Tạm dừng trận đấu do ${delayInjury[1].trim()} (${delayInjury[2].trim()}) chấn thương.`;
  if (/^Delay in match/i.test(text)) return "Trận đấu tạm dừng ít phút.";

  const corner = text.match(/^Corner,\s*(.+?)\.\s*Conceded by\s+([^.]+)/i);
  if (corner) return `Phạt góc cho ${corner[1].trim()} (${corner[2].trim()} phá bóng).`;

  const foul = text.match(/^Foul by\s+([^(]+)\(([^)]+)\)/i);
  if (foul) return `${foul[1].trim()} (${foul[2].trim()}) phạm lỗi.`;

  const handball = text.match(/^Hand\s*ball by\s+([^(]+)\(([^)]+)\)/i);
  if (handball) return `${handball[1].trim()} (${handball[2].trim()}) để bóng chạm tay.`;

  const freeKick = text.match(/^([^(]+)\(([^)]+)\)\s+wins a free kick\s*([^.]*)/i);
  if (freeKick) {
    const zoneRaw = freeKick[3] || "";
    const zone = FREE_KICK_ZONE_MAP.find(([p]) => p.test(zoneRaw))?.[1] || "";
    return `${freeKick[1].trim()} (${freeKick[2].trim()}) mang về quả đá phạt${zone ? ` ${zone}` : ""}.`;
  }

  const offside = text.match(/^Offside,\s*(.+?)\.\s*(?:.*?,\s*but\s+)?([A-Za-zÀ-ỹ\s.'-]+?)\s+is caught offside/i);
  if (offside) return `Việt vị (${offside[1].trim()}): ${offside[2].trim()}.`;

  const penConceded = text.match(/^Penalty conceded by\s+([^(]+)\(([^)]+)\)/i);
  if (penConceded) return `${penConceded[1].trim()} (${penConceded[2].trim()}) phạm lỗi dẫn đến phạt đền.`;

  const passSuffix = extractPassOriginSuffix(text);

  const attemptSaved = text.match(
    /^Attempt saved\.\s*([^(]+)\(([^)]+)\).*?\bis saved\b.*?\bby\s+([^(]+)\(/i
  );
  if (attemptSaved) {
    const action = /\bheader\b/i.test(text) ? "đánh đầu" : "dứt điểm";
    return `${attemptSaved[1].trim()} (${attemptSaved[2].trim()}) ${action} bị ${attemptSaved[3].trim()} cản phá${passSuffix}.`;
  }

  const attemptBlocked = text.match(/^Attempt blocked\.\s*([^(]+)\(([^)]+)\)/i);
  if (attemptBlocked) {
    const action = /\bheader\b/i.test(text) ? "đánh đầu" : "dứt điểm";
    return `${attemptBlocked[1].trim()} (${attemptBlocked[2].trim()}) ${action} bị chặn${passSuffix}.`;
  }

  const attemptMissed = text.match(/^Attempt missed\.\s*([^(]+)\(([^)]+)\)/i);
  if (attemptMissed) {
    const action = /\bheader\b/i.test(text) ? "đánh đầu" : "dứt điểm";
    return `${attemptMissed[1].trim()} (${attemptMissed[2].trim()}) ${action} chệch khung thành${passSuffix}.`;
  }

  const hitWoodwork = text.match(/^([^(]+)\(([^)]+)\)\s+hits the (bar|right post|left post|crossbar|woodwork)/i);
  if (hitWoodwork) {
    const target = /\b(?:bar|crossbar)\b/i.test(hitWoodwork[3]) ? "xà ngang" : "cột dọc";
    return `${hitWoodwork[1].trim()} (${hitWoodwork[2].trim()}) dứt điểm trúng ${target}${passSuffix}.`;
  }

  if (/^VAR Decision:/i.test(text)) {
    return text.replace(/^VAR Decision:\s*/i, "VAR: ").replace(/No Goal/i, "Không công nhận bàn thắng").replace(/Goal confirmed/i, "Công nhận bàn thắng");
  }

  return text;
}

interface StreamItem {
  id: string;
  minuteNum: number;
  orderIndex: number;
  timeDisplay: string;
  isKeyEvent: boolean;
  type?: KeyEventType | "commentary" | "other";
  title?: string;
  scoreTag?: string;
  subtitle?: string;
  text: string;
  isHome?: boolean;
  teamLabel?: string;
}

export const MatchTimelineSidebar: React.FC<MatchTimelineSidebarProps> = ({
  events = [],
  commentary = [],
  stats = [],
  homeTeamName,
  awayTeamName,
  homeTeamLogo,
  awayTeamLogo,
  isLive: _isLive,
  displayClock: _displayClock,
  statusText: _statusText,
  loading = false,
}) => {
  // Chế độ xem: Mặc định là 'all' (Tất cả diễn biến từ sân cỏ), người dùng có thể lọc nhanh 'events'
  const [viewMode, setViewMode] = useState<"events" | "all">("all");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleManualRefresh = () => {
    setIsManualRefreshing(true);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("nanaflix-refresh-match-summary"));
    }
    setTimeout(() => {
      setIsManualRefreshing(false);
    }, 800);
  };

  // Cuộn về đỉnh khi đổi tab hoặc thứ tự
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [viewMode, sortOrder]);

  // Tự động chuyển tab 'events' nếu trận đấu không có commentary nhưng có events
  useEffect(() => {
    if (commentary.length === 0 && events.length > 0) {
      setViewMode("events");
    }
  }, [events.length, commentary.length]);

  // 1. TRÍCH XUẤT MINI STATS (Kiểm soát bóng + 3 chỉ số nhanh)
  const possessionStat = useMemo(() => {
    return stats.find(
      (s) =>
        s.name === "possessionPct" ||
        /kiểm soát|possession/i.test(s.name) ||
        /kiểm soát|possession/i.test(s.label)
    );
  }, [stats]);

  const shotsStat = useMemo(() => {
    return stats.find(
      (s) => s.name === "totalShots" || s.name === "shotsTotal" || /tổng số cú sút|shots/i.test(s.name)
    );
  }, [stats]);

  const onTargetStat = useMemo(() => {
    return stats.find(
      (s) => s.name === "shotsOnTarget" || /sút trúng đích|on target/i.test(s.name)
    );
  }, [stats]);

  const cornersStat = useMemo(() => {
    return stats.find(
      (s) => s.name === "wonCorners" || s.name === "cornerKicks" || /phạt góc|corner/i.test(s.name)
    );
  }, [stats]);

  const { homePossPct, awayPossPct } = useMemo(() => {
    if (!possessionStat) return { homePossPct: 50, awayPossPct: 50 };
    const h = parseFloat(possessionStat.homeValue) || 50;
    const a = parseFloat(possessionStat.awayValue) || 50;
    const total = h + a;
    if (total === 0) return { homePossPct: 50, awayPossPct: 50 };
    const hPct = Math.round((h / total) * 100);
    return { homePossPct: hPct, awayPossPct: 100 - hPct };
  }, [possessionStat]);

  const hasStats = Boolean(possessionStat || shotsStat || onTargetStat || cornersStat);

  // 2. DANH SÁCH SỰ KIỆN CHÍNH THỨC (CHÍNH XÁC 100% TỪ summary.events - KHÔNG ĐOÁN TỰ BỊA)
  const pureKeyEvents = useMemo(() => {
    const list: StreamItem[] = events.map((ev, idx) => {
      const compact = buildCompactKeyEventDisplay({
        type: ev.type,
        event: ev,
        rawText: ev.text,
        homeTeamName,
        awayTeamName,
      });

      return {
        id: ev.id || `ev-${idx}`,
        minuteNum: parseMinuteNumber(ev.clock),
        orderIndex: idx,
        timeDisplay: formatEventMinute(ev.clock),
        isKeyEvent: true,
        type: ev.type,
        title: compact.title,
        scoreTag: compact.scoreTag,
        subtitle: compact.subtitle,
        text: ev.text || compact.title,
        isHome: compact.isHome,
        teamLabel: compact.teamLabel,
      };
    });

    if (sortOrder === "newest") {
      list.sort((a, b) => {
        if (b.minuteNum !== a.minuteNum) return b.minuteNum - a.minuteNum;
        return b.orderIndex - a.orderIndex;
      });
    } else {
      list.sort((a, b) => {
        if (a.minuteNum !== b.minuteNum) return a.minuteNum - b.minuteNum;
        return a.orderIndex - b.orderIndex;
      });
    }
    return list;
  }, [events, homeTeamName, awayTeamName, sortOrder]);

  // 3. TOÀN BỘ DÒNG BÌNH LUẬN + SỰ KIỆN ĐỒNG BỘ THEO THỜI GIAN & NGỮ NGHĨA (KHÔNG BỊ TRÙNG LẶP)
  const allStreamFeed = useMemo(() => {
    // Tập hợp ID các sự kiện đã được ghép khớp thành công với câu bình luận
    const matchedEventKeys = new Set<string>();

    // Chuẩn hóa tên cầu thủ để so khớp (lấy các từ có độ dài >= 3)
    const matchesPlayerName = (text: string, name?: string): boolean => {
      if (!name) return false;
      const lowerText = text.toLowerCase();
      const parts = name.toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
      if (parts.length === 0) return lowerText.includes(name.toLowerCase());
      return parts.some((p) => lowerText.includes(p));
    };

    // Kiểm tra xem dòng bình luận c có mô tả sự kiện ev không
    const findMatchingEvent = (cTimeNum: number, cText: string): MatchKeyEvent | undefined => {
      const lower = cText.toLowerCase();

      for (const ev of events) {
        const evKey = ev.id || `${ev.type}-${ev.clock}-${ev.playerName || ""}`;
        if (matchedEventKeys.has(evKey)) continue;

        const evTimeNum = parseMinuteNumber(ev.clock);
        // Chênh lệch phút không quá 1 (vì có thể commentary ghi 51' và event ghi 51' hoặc 50')
        if (Math.abs(evTimeNum - cTimeNum) > 100 && Math.abs(evTimeNum - cTimeNum) > 1) continue;

        if (ev.type === "yellow-card") {
          const hasYellowKeyword = /yellow card|thẻ vàng|booking|booked/i.test(lower);
          const hasPlayer = matchesPlayerName(lower, ev.playerName);
          if (hasYellowKeyword && hasPlayer) return ev;
        } else if (ev.type === "red-card") {
          const hasRedKeyword = /red card|thẻ đỏ|sent off/i.test(lower);
          const hasPlayer = matchesPlayerName(lower, ev.playerName);
          if (hasRedKeyword && hasPlayer) return ev;
        } else if (ev.type === "substitution") {
          const hasSubKeyword = /substitution|replaces|thay người|subbed/i.test(lower);
          const hasPlayer = matchesPlayerName(lower, ev.subInPlayer) || matchesPlayerName(lower, ev.subOutPlayer);
          if (hasSubKeyword && hasPlayer) return ev;
        } else if (ev.type === "missed-penalty") {
          const hasMissedPenKeyword = /penalty missed|missed penalty|penalty.*(?:saved|hits the post|missed)|hỏng phạt đền|trượt pen|hỏng 11m/i.test(lower);
          const hasPlayer = matchesPlayerName(lower, ev.playerName);
          if (hasMissedPenKeyword && (hasPlayer || !ev.playerName)) return ev;
        } else if (ev.type === "goal") {
          const hasGoalKeyword = /\b(goal|bàn thắng|scores|scored)\b/i.test(lower);
          const isNotSaved = !/saved|attempt saved|missed|blocked|disallowed|var|penalty missed|missed penalty/i.test(lower);
          const hasPlayer = matchesPlayerName(lower, ev.playerName);
          if (hasGoalKeyword && isNotSaved && hasPlayer) return ev;
        }
      }
      return undefined;
    };

    // A. Duyệt qua từng dòng bình luận: Nếu là dòng mô tả sự kiện chính thức thì rút gọn về chuẩn 2 dòng FotMob/SofaScore
    // kết hợp dữ liệu từ sự kiện chính thức và chi tiết (tỷ số, kiến tạo, lý do thẻ) trong câu bình luận
    const list: StreamItem[] = commentary.map((c, idx) => {
      const cTimeNum = parseMinuteNumber(c.time);
      const matchedEv = findMatchingEvent(cTimeNum, c.text || "");

      if (matchedEv) {
        const evKey = matchedEv.id || `${matchedEv.type}-${matchedEv.clock}-${matchedEv.playerName || ""}`;
        matchedEventKeys.add(evKey);
        const compact = buildCompactKeyEventDisplay({
          type: matchedEv.type,
          event: matchedEv,
          rawText: c.text || matchedEv.text,
          homeTeamName,
          awayTeamName,
        });

        return {
          id: `c-${idx}`,
          minuteNum: cTimeNum,
          orderIndex: typeof c.sequence === "number" ? c.sequence : idx,
          timeDisplay: formatEventMinute(c.time),
          isKeyEvent: true,
          type: matchedEv.type,
          title: compact.title,
          scoreTag: compact.scoreTag,
          subtitle: compact.subtitle,
          text: c.text || "",
          isHome: compact.isHome,
          teamLabel: compact.teamLabel,
        };
      }

      // Nhận diện dòng bình luận sút hỏng penalty trực tiếp từ text nếu không map được event
      const isMissedPenCommentary = /penalty missed|missed penalty|penalty.*(?:saved|hits the post|missed)|hỏng phạt đền|trượt pen|hỏng 11m/i.test(c.text || "");
      if (isMissedPenCommentary) {
        // Đánh dấu event missed-penalty nếu có cùng khoảng thời gian để tránh bị lặp ở khối fallback
        for (const ev of events) {
          if (ev.type === "missed-penalty") {
            const evTimeNum = parseMinuteNumber(ev.clock);
            if (Math.abs(evTimeNum - cTimeNum) <= 100 || Math.abs(evTimeNum - cTimeNum) <= 1) {
              const evKey = ev.id || `${ev.type}-${ev.clock}-${ev.playerName || ""}`;
              matchedEventKeys.add(evKey);
            }
          }
        }
        const compact = buildCompactKeyEventDisplay({
          type: "missed-penalty",
          rawText: c.text || "",
          homeTeamName,
          awayTeamName,
        });
        return {
          id: `c-${idx}`,
          minuteNum: cTimeNum,
          orderIndex: typeof c.sequence === "number" ? c.sequence : idx,
          timeDisplay: formatEventMinute(c.time),
          isKeyEvent: true,
          type: "missed-penalty",
          title: compact.title,
          subtitle: compact.subtitle,
          teamLabel: compact.teamLabel,
          isHome: compact.isHome,
          text: c.text || "",
        };
      }

      return {
        id: `c-${idx}`,
        minuteNum: cTimeNum,
        orderIndex: typeof c.sequence === "number" ? c.sequence : idx,
        timeDisplay: formatEventMinute(c.time),
        isKeyEvent: false,
        type: "commentary",
        text: formatCommentaryText(c.text || ""),
      };
    });

    // B. Với các sự kiện trong events mà KHÔNG tìm thấy dòng bình luận nào mô tả tương ứng,
    // thì bổ sung riêng vào để không bao giờ bị sót sự kiện
    events.forEach((ev, idx) => {
      const evKey = ev.id || `${ev.type}-${ev.clock}-${ev.playerName || ""}`;
      if (!matchedEventKeys.has(evKey)) {
        const compact = buildCompactKeyEventDisplay({
          type: ev.type,
          event: ev,
          rawText: ev.text,
          homeTeamName,
          awayTeamName,
        });

        list.push({
          id: `fallback-ev-${idx}-${evKey}`,
          minuteNum: parseMinuteNumber(ev.clock),
          orderIndex: (commentary.length > 0 ? commentary.length : 0) + idx,
          timeDisplay: formatEventMinute(ev.clock),
          isKeyEvent: true,
          type: ev.type,
          title: compact.title,
          scoreTag: compact.scoreTag,
          subtitle: compact.subtitle,
          text: ev.text || compact.title,
          isHome: compact.isHome,
          teamLabel: compact.teamLabel,
        });
      }
    });

    if (sortOrder === "newest") {
      list.sort((a, b) => {
        if (b.minuteNum !== a.minuteNum) return b.minuteNum - a.minuteNum;
        return b.orderIndex - a.orderIndex;
      });
    } else {
      list.sort((a, b) => {
        if (a.minuteNum !== b.minuteNum) return a.minuteNum - b.minuteNum;
        return a.orderIndex - b.orderIndex;
      });
    }

    return list;
  }, [commentary, events, homeTeamName, awayTeamName, sortOrder]);

  const displayedList = viewMode === "events" ? pureKeyEvents : allStreamFeed;
  const hasData = displayedList.length > 0 || hasStats || events.length > 0 || commentary.length > 0;

  // Chỉ hiển thị màn hình loading toàn phần khi THỰC SỰ chưa có dữ liệu nào (cả stream, events lẫn stats)
  if (loading && !hasData) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-zinc-500 space-y-2">
        <Activity className="w-5 h-5 animate-pulse text-netflix-red" />
        <p className="text-xs font-semibold">Đang tải diễn biến...</p>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col space-y-2.5 overflow-hidden pt-1">
      {/* 1. THỐNG KÊ NHANH PHẲNG (KHÔNG BỌC KHUNG THẺ CON LỒNG NHAU) */}
      {hasStats && (
        <div className="px-1 pb-2.5 border-b border-white/[0.06] space-y-2.5 shrink-0">
          {/* Thanh tỉ lệ kiểm soát bóng kèm Tên & Logo hai đội */}
          {possessionStat && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center text-[11px] font-sans leading-4 select-none">
                {/* Đội nhà */}
                <div className="flex items-center gap-1.5 min-w-0 justify-start leading-4">
                  {homeTeamLogo && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={homeTeamLogo}
                      alt=""
                      className="w-3.5 h-3.5 object-contain shrink-0"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                  <span
                    className="font-semibold text-zinc-200 truncate text-[11px] leading-4"
                    title={homeTeamName}
                  >
                    {homeTeamName}
                  </span>
                  <span className="font-semibold text-rose-400 tabular-nums shrink-0 text-[11px] leading-4">
                    {possessionStat.homeValue}%
                  </span>
                </div>

                {/* Nhãn Kiểm soát */}
                <span className="text-[11px] leading-4 text-zinc-500 font-medium shrink-0 px-2 text-center">
                  Kiểm soát
                </span>

                {/* Đội khách */}
                <div className="flex items-center justify-end gap-1.5 min-w-0 leading-4">
                  <span className="font-semibold text-sky-400 tabular-nums shrink-0 text-[11px] leading-4">
                    {possessionStat.awayValue}%
                  </span>
                  <span
                    className="font-semibold text-zinc-200 truncate text-[11px] leading-4 text-right"
                    title={awayTeamName}
                  >
                    {awayTeamName}
                  </span>
                  {awayTeamLogo && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={awayTeamLogo}
                      alt=""
                      className="w-3.5 h-3.5 object-contain shrink-0"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                </div>
              </div>
              <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden flex">
                <div
                  className="h-full bg-rose-500 transition-all duration-500 rounded-l-full"
                  style={{ width: `${homePossPct}%` }}
                />
                <div
                  className="h-full bg-sky-500 transition-all duration-500 rounded-r-full"
                  style={{ width: `${awayPossPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Chỉ số nhanh dạng hàng ngang phẳng, chỉ ngăn cách bằng hairline nhẹ */}
          <div className="grid grid-cols-3 divide-x divide-white/[0.06] text-center text-[11px] font-sans">
            {shotsStat && (
              <div className="px-1">
                <span className="text-zinc-500 text-[10px] block leading-tight">Tổng sút</span>
                <span className="font-semibold tabular-nums leading-4 block mt-0.5 text-xs">
                  <span className="text-rose-400">{shotsStat.homeValue}</span>
                  <span className="text-zinc-600 font-normal mx-1">-</span>
                  <span className="text-sky-400">{shotsStat.awayValue}</span>
                </span>
              </div>
            )}
            {onTargetStat && (
              <div className="px-1">
                <span className="text-zinc-500 text-[10px] block leading-tight">Trúng đích</span>
                <span className="font-semibold tabular-nums leading-4 block mt-0.5 text-xs">
                  <span className="text-rose-400">{onTargetStat.homeValue}</span>
                  <span className="text-zinc-600 font-normal mx-1">-</span>
                  <span className="text-sky-400">{onTargetStat.awayValue}</span>
                </span>
              </div>
            )}
            {cornersStat && (
              <div className="px-1">
                <span className="text-zinc-500 text-[10px] block leading-tight">Phạt góc</span>
                <span className="font-semibold tabular-nums leading-4 block mt-0.5 text-xs">
                  <span className="text-rose-400">{cornersStat.homeValue}</span>
                  <span className="text-zinc-600 font-normal mx-1">-</span>
                  <span className="text-sky-400">{cornersStat.awayValue}</span>
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. THANH LỌC & SẮP XẾP TỐI GIẢN */}
      <div className="flex items-center justify-between px-1 shrink-0 gap-2 text-[11px]">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("events")}
            className={`py-0.5 transition-colors flex items-center gap-1 cursor-pointer ${
              viewMode === "events"
                ? "text-white font-semibold"
                : "text-zinc-500 hover:text-zinc-300 font-medium"
            }`}
          >
            <span>Sự kiện</span>
            <span className="tabular-nums text-zinc-500">({events.length})</span>
          </button>

          {commentary.length > 0 && (
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={`py-0.5 transition-colors cursor-pointer ${
                viewMode === "all"
                  ? "text-white font-semibold"
                  : "text-zinc-500 hover:text-zinc-300 font-medium"
              }`}
            >
              Tất cả
            </button>
          )}

          {loading && hasData && (
            <Activity className="w-3 h-3 animate-spin text-netflix-red" />
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {displayedList.length > 1 && (
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === "newest" ? "oldest" : "newest"))}
              className="text-[11px] font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              {sortOrder === "newest" ? "Mới nhất" : "Cũ nhất"}
            </button>
          )}

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isManualRefreshing || loading}
            title="Làm mới diễn biến"
            className="p-1 text-zinc-500 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Làm mới diễn biến"
          >
            <RotateCw
              className={`w-3 h-3 ${
                isManualRefreshing || (loading && hasData) ? "animate-spin text-netflix-red" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {/* 3. DANH SÁCH DIỄN BIẾN PHẲNG */}
      {displayedList.length === 0 ? (
        <div className="py-6 px-3 text-center space-y-2">
          {viewMode === "events" && allStreamFeed.length > 0 ? (
            <>
              <p className="text-xs font-medium text-zinc-400 font-sans">
                Chưa có bàn thắng, thẻ phạt hay thay người
              </p>
              <button
                type="button"
                onClick={() => setViewMode("all")}
                className="inline-flex items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/[0.12] px-3 py-1 text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer"
              >
                Xem tất cả diễn biến ({allStreamFeed.length})
              </button>
            </>
          ) : (
            <div className="space-y-1">
              <p className="text-xs font-medium text-zinc-300 font-sans">
                Chưa có diễn biến chính
              </p>
              <p className="text-[11px] text-zinc-500 font-sans leading-relaxed">
                Bàn thắng, thẻ phạt và thay người sẽ tự cập nhật tại đây.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-0.5 scrollbar-thin"
        >
          {displayedList.map((item) => {
            // A. SỰ KIỆN CHÍNH THỨC (Bàn thắng, Thẻ, Thay người — chữ thẳng hàng tuyệt đối, icon neo bên phải)
            if (item.isKeyEvent) {
              const hasEventIcon =
                item.type === "goal" ||
                item.type === "missed-penalty" ||
                item.type === "yellow-card" ||
                item.type === "red-card" ||
                item.type === "substitution";

              return (
                <div
                  key={item.id}
                  className={`flex items-start gap-2.5 py-2 px-1.5 rounded-lg hover:bg-white/[0.04] transition-colors text-xs ${
                    item.type === "goal" ? "bg-white/[0.04]" : ""
                  }`}
                >
                  <span className="w-11 shrink-0 text-right font-sans font-semibold tabular-nums text-zinc-200 pt-0.5 whitespace-nowrap">
                    {item.timeDisplay}
                  </span>

                  <div className="flex-1 min-w-0">
                    {item.title ? (
                      <>
                        <div className="flex items-baseline gap-2 min-w-0">
                          <p className="text-xs font-semibold text-white font-sans leading-snug truncate">
                            {item.title}
                          </p>
                          {item.scoreTag && (
                            <span className="shrink-0 text-[11px] font-semibold font-sans tabular-nums text-zinc-300">
                              {item.scoreTag}
                            </span>
                          )}
                        </div>
                        {(item.teamLabel || item.subtitle) && (
                          <p className="text-[11px] font-sans leading-snug mt-0.5 truncate">
                            {item.teamLabel && (
                              <span
                                className={`font-medium ${
                                  item.isHome ? "text-rose-400/90" : "text-sky-400/90"
                                }`}
                              >
                                {item.teamLabel}
                              </span>
                            )}
                            {item.teamLabel && item.subtitle && (
                              <span className="text-zinc-600 mx-1.5">·</span>
                            )}
                            {item.subtitle && (
                              <span className="text-zinc-400">{item.subtitle}</span>
                            )}
                          </p>
                        )}
                      </>
                    ) : (
                      <p
                        className={`text-xs font-sans leading-relaxed ${
                          item.type === "goal"
                            ? "font-semibold text-white"
                            : item.type === "red-card"
                              ? "text-rose-300 font-medium"
                              : "text-zinc-200"
                        }`}
                      >
                        {item.text}
                      </p>
                    )}
                  </div>

                  {hasEventIcon && (
                    <div className="w-4 h-4 shrink-0 flex items-center justify-center pt-0.5">
                      {item.type === "goal" && <SoccerBallIcon className="w-4 h-4" />}
                      {item.type === "missed-penalty" && <MissedPenaltyIcon className="w-4 h-4" />}
                      {item.type === "yellow-card" && <FotmobYellowCardIcon className="w-3 h-4" />}
                      {item.type === "red-card" && <FotmobRedCardIcon className="w-3 h-4" />}
                      {item.type === "substitution" && <FotmobSubSwapIcon className="w-4 h-4" />}
                    </div>
                  )}
                </div>
              );
            }

            // B. DIỄN BIẾN BÌNH LUẬN THƯỜNG (Chữ thẳng hàng tuyệt đối cùng cột với sự kiện chính)
            return (
              <div
                key={item.id}
                className="flex items-start gap-2.5 py-1.5 px-1.5 rounded-lg hover:bg-white/[0.03] transition-colors text-xs"
              >
                <span className="w-11 shrink-0 text-right font-sans font-medium tabular-nums text-zinc-500 pt-0.5 whitespace-nowrap">
                  {item.timeDisplay}
                </span>
                <p className="text-zinc-300/90 leading-relaxed flex-1 font-sans">{item.text}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MatchTimelineSidebar;
