"use client";

import React, { useState, useRef, useEffect, useId, useCallback } from "react";

export type TooltipSide = "top" | "bottom" | "left" | "right";
export type TooltipAlign = "center" | "start" | "end";

export interface TooltipProps {
  content: React.ReactNode;
  shortcut?: string;
  side?: TooltipSide;
  align?: TooltipAlign;
  offset?: "default" | "player";
  delayMs?: number;
  disabled?: boolean;
  className?: string;
  wrapperClassName?: string;
  children: React.ReactNode;
}

/**
 * Unified Dark Cinema Tooltip component for Nanaflix.
 * Clean frosted glass pill without clumsy arrows, matching YouTube / Apple TV+.
 */
export function Tooltip({
  content,
  shortcut,
  side = "top",
  align = "center",
  offset = "default",
  delayMs = 150,
  disabled = false,
  className = "",
  wrapperClassName = "",
  children,
}: TooltipProps) {
  const [isOpen, setIsOpen] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [effectiveAlign, setEffectiveAlign] = useState<TooltipAlign>(align);
  const tooltipId = useId();

  useEffect(() => {
    setEffectiveAlign(align);
  }, [align]);

  const updateAlignment = useCallback(() => {
    if (align !== "center") {
      setEffectiveAlign(align);
      return;
    }
    if (!wrapperRef.current || typeof window === "undefined") return;
    try {
      const rect = wrapperRef.current.getBoundingClientRect();
      if (rect.left < 140) {
        setEffectiveAlign("start");
      } else if (window.innerWidth - rect.right < 140) {
        setEffectiveAlign("end");
      } else {
        setEffectiveAlign("center");
      }
    } catch {}
  }, [align]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const handleMouseEnter = useCallback(() => {
    if (disabled || !content) return;
    clearTimer();
    updateAlignment();
    timerRef.current = setTimeout(() => {
      setIsOpen(true);
    }, delayMs);
  }, [disabled, content, clearTimer, delayMs, updateAlignment]);

  const handleMouseLeave = useCallback(() => {
    clearTimer();
    setIsOpen(false);
  }, [clearTimer]);

  const handleFocus = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    if (disabled || !content) return;
    try {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.matches !== "function" || !target.matches(":focus-visible")) {
        return;
      }
    } catch {
      return;
    }
    clearTimer();
    updateAlignment();
    setIsOpen(true);
  }, [disabled, content, clearTimer, updateAlignment]);

  const handlePointerDown = useCallback(() => {
    clearTimer();
    setIsOpen(false);
  }, [clearTimer]);

  const handleBlur = useCallback(() => {
    clearTimer();
    setIsOpen(false);
  }, [clearTimer]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsOpen(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  if (disabled || !content) {
    return <>{children}</>;
  }

  // Positioning logic
  let positionClass = "";
  const topGapClass = offset === "player" ? "mb-6" : "mb-2.5";

  if (side === "top") {
    if (effectiveAlign === "start") {
      positionClass = `bottom-full ${topGapClass} left-0`;
    } else if (effectiveAlign === "end") {
      positionClass = `bottom-full ${topGapClass} right-0`;
    } else {
      positionClass = `bottom-full ${topGapClass} left-1/2 -translate-x-1/2`;
    }
  } else if (side === "bottom") {
    if (effectiveAlign === "start") {
      positionClass = "top-full mt-2.5 left-0";
    } else if (effectiveAlign === "end") {
      positionClass = "top-full mt-2.5 right-0";
    } else {
      positionClass = "top-full mt-2.5 left-1/2 -translate-x-1/2";
    }
  } else if (side === "left") {
    positionClass = "right-full mr-2.5 top-1/2 -translate-y-1/2";
  } else if (side === "right") {
    positionClass = "left-full ml-2.5 top-1/2 -translate-y-1/2";
  }

  const hasExplicitPosition = /(?:^|\s)(?:absolute|fixed|sticky|static)\b/.test(wrapperClassName);

  return (
    <div
      ref={wrapperRef}
      className={`${hasExplicitPosition ? "" : "relative "}inline-flex items-center justify-center ${wrapperClassName}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onPointerDown={handlePointerDown}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    >
      {children}

      {/* Tooltip Content Container */}
      <div
        id={tooltipId}
        role="tooltip"
        aria-hidden={!isOpen}
        suppressHydrationWarning
        className={`pointer-events-none select-none absolute z-50 whitespace-nowrap px-3 py-1 rounded-full bg-zinc-900/40 backdrop-blur-md text-white text-xs font-medium tracking-normal shadow-[0_2px_12px_rgba(0,0,0,0.22)] transition-all duration-150 ease-out hidden sm:flex items-center gap-1.5 ${positionClass} ${
          isOpen
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 pointer-events-none " +
              (side === "top" ? "translate-y-1" : side === "bottom" ? "-translate-y-1" : "")
        } ${className}`}
      >
        <span>{content}</span>
        {shortcut && (
          <kbd className="px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-sans tabular-nums text-zinc-200 leading-none">
            {shortcut}
          </kbd>
        )}
      </div>
    </div>
  );
}

export default Tooltip;
