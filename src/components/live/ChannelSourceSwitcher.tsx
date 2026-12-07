"use client";

import React, { useCallback, KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";

export interface ChannelSourceSwitcherProps {
  /**
   * Chế độ hoạt động: "channel" cho Live TV hoặc "source" cho Live Football
   */
  type: "channel" | "source";
  /**
   * Tên kênh hoặc tên nguồn hiện tại (ví dụ: "VTV3 HD", "Server 1 - BLV Giàng A Phò")
   */
  currentName: string;
  /**
   * Vị trí index hiện tại (0-indexed)
   */
  currentIndex: number;
  /**
   * Tổng số kênh / nguồn khả dụng
   */
  totalCount: number;
  /**
   * Callback khi bấm chuyển kênh/nguồn trước đó
   */
  onPrevious: () => void;
  /**
   * Callback khi bấm chuyển kênh/nguồn kế tiếp
   */
  onNext: () => void;
  /**
   * Callback khi bấm vào vùng giữa để mở/đóng danh sách đầy đủ
   */
  onOpenList?: () => void;
  /**
   * Trạng thái danh sách đang mở hay đóng
   */
  isListOpen?: boolean;
  /**
   * Cho phép xoay vòng (loop) danh sách khi tới phần tử đầu/cuối
   * Mặc định: true
   */
  canLoop?: boolean;
  /**
   * Disabled toàn bộ control
   */
  disabled?: boolean;
  /**
   * Class name tùy chỉnh thêm
   */
  className?: string;
}

export const ChannelSourceSwitcher: React.FC<ChannelSourceSwitcherProps> = ({
  type,
  currentName,
  currentIndex,
  totalCount,
  onPrevious,
  onNext,
  onOpenList,
  isListOpen = false,
  canLoop = true,
  disabled = false,
  className = "",
}) => {
  const isChannel = type === "channel";
  const displayIndex = totalCount > 0 ? (currentIndex >= 0 ? currentIndex + 1 : 1) : 0;
  const displayTotal = totalCount > 0 ? totalCount : 1;

  // Xử lý boundary cho nút Previous / Next
  const isSingleItem = totalCount <= 1 || disabled;
  const isPrevDisabled = isSingleItem || (!canLoop && currentIndex <= 0);
  const isNextDisabled = isSingleItem || (!canLoop && currentIndex >= totalCount - 1);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        if (!isPrevDisabled) onPrevious();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        if (!isNextDisabled) onNext();
      } else if (e.key === "Escape" && isListOpen && onOpenList) {
        e.preventDefault();
        e.stopPropagation();
        onOpenList();
      }
    },
    [disabled, isPrevDisabled, isNextDisabled, onPrevious, onNext, isListOpen, onOpenList],
  );

  const label = isChannel ? "Đổi kênh" : "Đổi nguồn";
  const listTitle = isChannel
    ? "Mở danh sách kênh truyền hình (Phím C)"
    : "Mở danh sách nguồn phát của trận (Phím C)";
  const tooltipText = currentName
    ? `${isChannel ? "Đang xem" : "Nguồn"}: ${currentName}`
    : listTitle;

  return (
    <Tooltip content={tooltipText} side="top" offset="player">
      <button
        type="button"
        data-player-control="true"
        onClick={(e) => {
          e.stopPropagation();
          onOpenList?.();
        }}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        aria-label={listTitle}
        aria-expanded={isListOpen}
        aria-haspopup="listbox"
        className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-full inline-flex items-center gap-1 sm:gap-1.5 text-xs sm:text-[13px] font-medium leading-none backdrop-blur-sm transition cursor-pointer shrink-0 select-none outline-none focus-visible:ring-2 touch-manipulation ${
          isChannel ? "focus-visible:ring-netflix-red" : "focus-visible:ring-white/40"
        } ${
          isListOpen
            ? isChannel
              ? "bg-netflix-red/85 text-white"
              : "bg-white/25 text-white"
            : "bg-zinc-900/40 hover:bg-zinc-900/55 text-white"
        } ${disabled ? "opacity-50 cursor-not-allowed" : "active:scale-95"} ${className}`}
      >
        <span className="whitespace-nowrap leading-none">{label}</span>

        {totalCount > 1 && (
          <span className="font-sans tabular-nums text-zinc-300 whitespace-nowrap leading-none">
            {displayIndex}/{displayTotal}
          </span>
        )}

        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-300 shrink-0 transition-transform duration-200 ${
            isListOpen ? "rotate-180 text-white" : ""
          }`}
        />
      </button>
    </Tooltip>
  );
};

export default ChannelSourceSwitcher;
