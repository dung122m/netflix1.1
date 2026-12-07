"use client";

import React from "react";
import { MatchLeadersGroup, MatchLeaderAthlete } from "@/services/live/football/types";
import { toDarkModeLogoUrl } from "@/services/live/football/footballLogoService";

interface MatchLeadersCardProps {
  leaders?: MatchLeadersGroup[];
}

const LEADER_STAT_LABEL_VI: Record<string, string> = {
  SHOT: "cú sút",
  SH: "cú sút",
  ACPASS: "chính xác",
  PASS: "đường chuyền",
  DINT: "can thiệp",
  INT: "đánh chặn",
  SV: "cứu thua",
  G: "bàn",
  A: "kiến tạo",
  FC: "phạm lỗi",
  YC: "thẻ vàng",
  RC: "thẻ đỏ",
};

function formatLeaderMainLabel(rawLabel?: string): string {
  if (!rawLabel) return "";
  const upper = rawLabel.trim().toUpperCase();
  return LEADER_STAT_LABEL_VI[upper] || rawLabel.trim().toLowerCase();
}

function formatLeaderSubText(rawSubText?: string): string {
  if (!rawSubText) return "";
  return rawSubText
    .replace(/\bSOGA\b/g, "sút phải đỡ")
    .replace(/\bSOG\b/g, "trúng đích")
    .replace(/\bPASS\b/g, "đường chuyền")
    .replace(/\bACPASS\b/g, "chính xác")
    .replace(/\bBCC\b/g, "cơ hội tạo ra")
    .replace(/\bTKL\b/g, "tắc bóng")
    .replace(/\bDUELW\b/g, "thắng tranh chấp")
    .replace(/\bSHOT\b/g, "cú sút")
    .replace(/\bSH\b/g, "cú sút")
    .replace(/\bSV\b/g, "cứu thua")
    .trim();
}

function AthleteLeaderItem({ leader }: { leader: MatchLeaderAthlete }) {
  const formattedLabel = formatLeaderMainLabel(leader.statLabel);
  const formattedSubText = formatLeaderSubText(leader.subText);

  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-white/[0.04] last:border-b-0 font-sans text-xs">
      {/* CỘT TRÁI: SỐ ÁO PHẲNG + TÊN CẦU THỦ + CHỈ MỤC */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="w-6 text-right text-zinc-500 font-sans font-semibold tabular-nums text-xs shrink-0">
          {leader.jersey || "-"}
        </span>

        <div className="min-w-0 flex-1">
          <p className="font-semibold text-zinc-100 text-xs sm:text-[13px] truncate">
            {leader.name}
          </p>
          <p className="text-[11px] text-zinc-500 truncate mt-0.5">
            {leader.categoryName}
          </p>
        </div>
      </div>

      {/* CỘT PHẢI: CHỈ SỐ TIẾNG VIỆT RÕ RÀNG */}
      <div className="flex flex-col items-end shrink-0 text-right">
        <span className="font-sans font-semibold tabular-nums text-xs sm:text-[13px] text-white">
          {leader.statValue}
          {formattedLabel ? (
            <span className="text-[11px] font-normal text-zinc-400 ml-1">
              {formattedLabel}
            </span>
          ) : null}
        </span>
        {formattedSubText && (
          <span className="font-sans tabular-nums text-[10.5px] text-zinc-500">
            {formattedSubText}
          </span>
        )}
      </div>
    </div>
  );
}

export function MatchLeadersCard({ leaders }: MatchLeadersCardProps) {
  if (!leaders || leaders.length === 0) return null;

  return (
    <div className="space-y-3 pt-2">
      {/* HEADER PHẲNG, KHÔNG ICON VÀ KHÔNG TEXT THỪA */}
      <div className="pb-2 border-b border-white/[0.06]">
        <h4 className="text-xs sm:text-sm font-semibold text-white truncate font-sans">
          Cầu thủ nổi bật
        </h4>
      </div>

      {/* 2 CỘT CHO 2 ĐỘI */}
      <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x md:divide-white/[0.06] gap-y-4 md:gap-x-6">
        {leaders.map((group, idx) => {
          const logo = group.teamLogo ? toDarkModeLogoUrl(group.teamLogo) : "";

          return (
            <div key={`leader-team-${idx}`} className={`space-y-1.5 ${idx === 1 ? "md:pl-6" : ""}`}>
              <div className="flex items-center gap-2 pb-1 text-xs">
                {logo && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={logo} alt="" loading="lazy" className="w-4 h-4 object-contain shrink-0" />
                )}
                <span className="font-semibold text-zinc-300 truncate">{group.teamName}</span>
              </div>

              <div>
                {group.leaders.map((leader, lIdx) => (
                  <AthleteLeaderItem key={`leader-${idx}-${lIdx}`} leader={leader} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
