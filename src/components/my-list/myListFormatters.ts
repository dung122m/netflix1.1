import type { WatchHistoryItem } from "@/lib/watchHistory";
import { normalizeForMatch } from "@/lib/stringUtils";
import { getPaginationPages } from "@/lib/pagination";

export type HistorySortOrder = "recent" | "oldest";

export interface HistoryPaginationResult {
  items: WatchHistoryItem[];
  totalFiltered: number;
  totalPages: number;
  currentPage: number;
  pages: (number | string)[];
}

/**
 * Filter watch history by Vietnamese/international title, sort newest or oldest first,
 * and slice the requested page with clamped bounds and pagination window entries.
 */
export function filterAndPaginateHistory(
  history: WatchHistoryItem[],
  options: {
    query: string;
    sortOrder: HistorySortOrder;
    currentPage: number;
    pageSize: number;
  },
): HistoryPaginationResult {
  const { query, sortOrder, currentPage, pageSize } = options;
  const safePageSize = Number.isFinite(pageSize) && pageSize >= 1 ? Math.floor(pageSize) : 24;
  const normalizedQuery = normalizeForMatch(query);

  const filtered = normalizedQuery
    ? history.filter((item) => {
        const titleNorm = normalizeForMatch(item.title);
        const originNorm = normalizeForMatch(item.origin_name);
        return (
          titleNorm.includes(normalizedQuery) ||
          originNorm.includes(normalizedQuery)
        );
      })
    : history;

  const sorted = [...filtered].sort((a, b) => {
    const timeA = Number(a.updatedAt) || 0;
    const timeB = Number(b.updatedAt) || 0;
    return sortOrder === "oldest" ? timeA - timeB : timeB - timeA;
  });

  const totalFiltered = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / safePageSize));
  const safePage =
    Number.isFinite(currentPage) && currentPage >= 1
      ? Math.min(Math.floor(currentPage), totalPages)
      : 1;
  const start = (safePage - 1) * safePageSize;

  return {
    items: sorted.slice(start, start + safePageSize),
    totalFiltered,
    totalPages,
    currentPage: safePage,
    pages: getPaginationPages(safePage, totalPages),
  };
}

export function formatTimeAgo(timestamp?: number): string {
  if (!timestamp) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Hôm qua";
  if (diffDays < 30) return `${diffDays} ngày trước`;
  return `${Math.floor(diffDays / 30)} tháng trước`;
}

export function formatCommentDate(timestamp: number | string): string {
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} • ${hours}:${minutes}`;
}

