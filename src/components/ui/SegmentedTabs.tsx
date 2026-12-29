"use client";

import React from "react";
import { LucideIcon } from "lucide-react";

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon?: LucideIcon | React.ComponentType<{ className?: string }>;
  iconColor?: string;
  count?: number;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string = string> {
  tabs: SegmentedTabItem<T>[];
  activeTab: T;
  onChange: (tabId: T) => void;
  variant?: "pills" | "contained" | "compact";
  size?: "sm" | "md";
  className?: string;
  scrollable?: boolean;
  wrap?: boolean;
  ariaLabel?: string;
}

export function SegmentedTabs<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  variant = "pills",
  size = "md",
  className = "",
  scrollable = true,
  wrap = true,
  ariaLabel = "Thanh điều hướng danh mục",
}: SegmentedTabsProps<T>) {
  const isContained = variant === "contained";
  const isCompact = variant === "compact";
  const isSm = size === "sm" || isCompact;

  const scrollWrapperClass = scrollable
    ? "w-full min-w-0 max-w-full overflow-x-auto scrollbar-none pb-1 no-scrollbar flex items-center touch-pan-x touch-pan-y"
    : wrap
      ? "flex items-center flex-wrap"
      : "flex items-center flex-nowrap w-max";

  const containerClass = isContained
    ? `inline-flex w-fit p-1 rounded-xl bg-zinc-900/90 items-center gap-1 shadow-md shadow-black/40 ${
        scrollable ? "max-w-full overflow-x-auto scrollbar-none no-scrollbar touch-pan-x" : ""
      } ${className}`
    : `${scrollWrapperClass} gap-2 ${className}`;

  return (
    <div role="tablist" aria-label={ariaLabel} className={containerClass}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        const Icon = tab.icon;

        let buttonStyle = "";

        if (isContained) {
          buttonStyle = isActive
            ? "bg-white/[0.12] text-white font-semibold"
            : "text-zinc-400 hover:text-white hover:bg-white/[0.05] font-medium";
        } else {
          buttonStyle = isActive
            ? "bg-white text-zinc-950 font-semibold"
            : "bg-zinc-900/90 text-zinc-300 hover:text-white hover:bg-zinc-800 font-medium";
        }

        const sizeStyle = isContained
          ? isSm
            ? "px-3 sm:px-3.5 py-1.5 min-h-[34px] text-xs rounded-lg"
            : "px-3.5 sm:px-4 py-2 min-h-[38px] text-xs sm:text-sm rounded-lg"
          : isSm
            ? "px-3 py-1.5 min-h-[34px] sm:px-3.5 text-xs rounded-xl"
            : "px-3.5 py-2 min-h-[38px] sm:px-4 text-xs sm:text-sm rounded-xl";

        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
            className={`flex-none shrink-0 flex items-center gap-1.5 sm:gap-2 transition-all duration-200 cursor-pointer whitespace-nowrap active:scale-95 outline-none select-none ${sizeStyle} ${buttonStyle} ${
              tab.disabled ? "opacity-40 cursor-not-allowed pointer-events-none" : ""
            }`}
          >
            {Icon && (
              <Icon
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 transition-colors ${
                  isActive
                    ? isContained
                      ? "text-white"
                      : "text-zinc-950"
                    : tab.iconColor || "text-zinc-400"
                }`}
              />
            )}

            <span>{tab.label}</span>

            {/* SỐ ĐẾM / BADGE */}
            {typeof tab.count === "number" && (
              <span
                className={`font-sans tabular-nums text-[11px] sm:text-xs transition-opacity ${
                  isActive
                    ? isContained
                      ? "text-white/90"
                      : "text-zinc-700"
                    : "text-zinc-400"
                }`}
              >
                ({tab.count})
              </span>
            )}

            {tab.badge && <span className="shrink-0">{tab.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default SegmentedTabs;
