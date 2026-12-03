"use client";

import React from "react";
import Link from "next/link";
import {
  RefreshCw,
  Home,
} from "lucide-react";
import { AdminMetrics } from "../adminUtils";

interface AdminHeaderProps {
  userEmail?: string | null;
  isManualRefreshing: boolean;
  onManualRefresh: () => void;
}

export function AdminHeader({
  userEmail,
  isManualRefreshing,
  onManualRefresh,
}: AdminHeaderProps) {
  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 sm:pb-6 border-b border-white/[0.08]">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 mb-1 flex-wrap">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-white truncate">
            Nanaflix Admin
          </h1>
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.08] text-zinc-300 font-medium flex-shrink-0">
            Super Admin
          </span>
        </div>
        <p className="text-xs text-zinc-400 flex items-center gap-2 flex-wrap">
          <span className="truncate max-w-[260px] sm:max-w-none">
            Đăng nhập: <strong className="text-zinc-200 font-medium">{userEmail}</strong>
          </span>
          <span className="text-zinc-600">•</span>
          <span className="inline-flex items-center gap-1.5 text-zinc-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Supabase Connected
          </span>
        </p>
      </div>

      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={onManualRefresh}
          disabled={isManualRefreshing}
          className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-semibold transition cursor-pointer active:scale-95 disabled:opacity-50"
        >
          <RefreshCw size={13} className={isManualRefreshing ? "animate-spin" : ""} />
          <span>{isManualRefreshing ? "Đang tải..." : "Làm Mới"}</span>
        </button>
        <Link
          href="/"
          className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/[0.08] text-zinc-200 hover:text-white text-xs font-semibold transition"
        >
          <Home size={13} />
          <span>Về Trang Chủ</span>
        </Link>
      </div>
    </div>
  );
}

interface AdminMetricsGridProps {
  metrics: AdminMetrics;
  totalMemberCount: number | null;
}

export function AdminMetricsGrid({
  metrics,
  totalMemberCount,
}: AdminMetricsGridProps) {
  const metricCards = [
    {
      label: "Tổng bình luận",
      value: metrics.totalComments,
      caption: "Bình luận & phản hồi",
      highlightClass: "text-white",
    },
    {
      label: "Thành viên",
      value: totalMemberCount === null ? "—" : metrics.uniqueUsers,
      caption: "Thành viên ghi nhận",
      highlightClass: "text-white",
      isLoading: totalMemberCount === null,
    },
    {
      label: "Phim có bình luận",
      value: metrics.uniqueMovies,
      caption: "Phim được thảo luận",
      highlightClass: "text-white",
    },
    {
      label: "Vi phạm / Cờ",
      value: metrics.flaggedCount,
      caption: "Cần Admin xét duyệt",
      highlightClass: metrics.flaggedCount > 0 ? "text-red-400" : "text-white",
    },
    {
      label: "Cảnh báo Spoil",
      value: metrics.spoilerCount,
      caption: "Cảnh báo nội dung",
      highlightClass: metrics.spoilerCount > 0 ? "text-amber-300" : "text-white",
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
      {metricCards.map((card) => (
        <div
          key={card.label}
          className="p-3.5 sm:p-4 rounded-2xl bg-zinc-900/75 border border-white/[0.06] flex flex-col justify-between"
        >
          <span className="text-[11px] sm:text-xs font-medium text-zinc-400 truncate">
            {card.label}
          </span>
          <div className={`text-xl sm:text-2xl font-bold mt-2 flex items-baseline gap-1 font-sans tabular-nums ${card.highlightClass}`}>
            <span className={card.isLoading ? "text-zinc-500 text-lg" : ""}>
              {card.value}
            </span>
          </div>
          <p className="text-[11px] text-zinc-500 mt-1 truncate">{card.caption}</p>
        </div>
      ))}
    </div>
  );
}

