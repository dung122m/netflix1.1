import React from "react";

export interface SectionHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailingBadge?: React.ReactNode;
  titleExtra?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  variant?: "default" | "compact";
  inlineActionsOnMobile?: boolean;
}

export function SectionHeader({
  title,
  subtitle,
  trailingBadge,
  titleExtra,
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
          : "flex-col md:flex-row md:items-end gap-3"
      } justify-between mb-4 sm:mb-5 px-0 ${className}`}
    >
      <div className="min-w-0 w-full md:w-auto">
        <div className="flex items-center justify-between md:justify-start gap-3 min-w-0">
          <h2 className="text-xl sm:text-2xl md:text-[26px] font-black tracking-tight text-white flex items-center gap-2.5 flex-wrap sm:flex-nowrap min-w-0">
            <span className="truncate leading-[1.35] py-0.5">{title}</span>
            {trailingBadge}
          </h2>
          {titleExtra && <div className="shrink-0">{titleExtra}</div>}
        </div>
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

