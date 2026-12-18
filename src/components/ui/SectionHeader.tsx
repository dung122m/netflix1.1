import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

export interface SectionHeaderProps {
  title: React.ReactNode;
  titleHref?: string;
  titleAriaLabel?: string;
  subtitle?: React.ReactNode;
  trailingBadge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  variant?: "default" | "compact";
  inlineActionsOnMobile?: boolean;
}

export function SectionHeader({
  title,
  titleHref,
  titleAriaLabel,
  subtitle,
  trailingBadge,
  actions,
  className = "",
  variant = "default",
  inlineActionsOnMobile = false,
}: SectionHeaderProps) {
  const isCompact = variant === "compact";

  if (isCompact) {
    return (
      <div className={`flex items-center justify-between mb-3 px-0 ${className}`}>
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-white tracking-tight leading-[1.35] py-0.5 truncate flex items-center gap-2">
            <span>{title}</span>
            {trailingBadge}
          </h2>
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
    );
  }

  return (
    <div
      className={`flex ${
        inlineActionsOnMobile
          ? "flex-row items-center gap-3"
          : `flex-col md:flex-row ${subtitle ? "md:items-end" : "md:items-center"} gap-3`
      } justify-between mb-4 sm:mb-5 px-0 ${className}`}
    >
      <div className="min-w-0">
        <h2 className="text-xl sm:text-2xl md:text-[26px] font-black tracking-tight text-white flex items-center gap-2.5 flex-wrap sm:flex-nowrap min-w-0">
          {titleHref ? (
            <Link
              href={titleHref}
              aria-label={titleAriaLabel}
              prefetch={false}
              className="inline-flex items-center gap-1 min-w-0 group rounded-md outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <span className="truncate leading-[1.35] py-0.5">{title}</span>
              <ChevronRight
                className="w-5 h-5 md:w-[22px] md:h-[22px] text-zinc-400 group-hover:text-white transition-colors duration-200 shrink-0 translate-y-[0.5px]"
                strokeWidth={2.75}
                aria-hidden="true"
              />
            </Link>
          ) : (
            <span className="truncate leading-[1.35] py-0.5">{title}</span>
          )}
          {trailingBadge}
        </h2>
        {subtitle && (
          <p className="mt-1 text-xs sm:text-sm text-zinc-400 max-w-[65ch] leading-relaxed line-clamp-2">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div
          className={`flex items-center justify-end gap-3 shrink-0 max-w-full ${
            inlineActionsOnMobile ? "" : "self-start md:self-auto"
          }`}
        >
          {actions}
        </div>
      )}
    </div>
  );
}

export default SectionHeader;

