"use client";

import React, { useEffect, useState, useRef, useCallback, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Normalize pathname and query string into a canonical route key so URL encoding
 * differences (`%20` vs `+` from encodeURIComponent vs URLSearchParams, or param order)
 * never trigger a false loading state on Back/Forward popstate or same-URL clicks.
 */
export function normalizeRouteUrl(pathname: string, search: string): string {
  let normalizedPath = pathname || "/";
  try {
    normalizedPath = decodeURIComponent(normalizedPath);
  } catch {}
  const rawQuery = search.startsWith("?") ? search.slice(1) : search;
  if (!rawQuery) return normalizedPath;
  const params = new URLSearchParams(rawQuery);
  params.sort();
  const serialized = params.toString();
  return serialized ? `${normalizedPath}?${serialized}` : normalizedPath;
}

function NavigationProgressBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);

  const progressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const finishTimerRef = useRef<NodeJS.Timeout | null>(null);
  const safetyTimerRef = useRef<NodeJS.Timeout | null>(null);
  const popStateDelayRef = useRef<NodeJS.Timeout | null>(null);
  const isRunningRef = useRef(false);

  const currentUrl = normalizeRouteUrl(pathname, searchParams?.toString() ?? "");
  const lastUrlRef = useRef(currentUrl);

  const stopLoading = useCallback(() => {
    if (popStateDelayRef.current) {
      clearTimeout(popStateDelayRef.current);
      popStateDelayRef.current = null;
    }
    if (!isRunningRef.current) return;
    isRunningRef.current = false;

    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }

    setProgress(100);

    if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    finishTimerRef.current = setTimeout(() => {
      setLoading(false);
      setProgress(0);
    }, 280);
  }, []);

  const startLoading = useCallback(() => {
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }

    isRunningRef.current = true;
    setLoading(true);
    setProgress(18);

    // Tăng dần tiến trình giả lập mượt mà: 18% -> 48% -> 72% -> 88%
    let current = 18;
    progressTimerRef.current = setInterval(() => {
      current += (90 - current) * 0.16;
      setProgress((prev) => {
        if (prev >= 90) return prev;
        return Math.min(current, 90);
      });
    }, 100);

    // Timeout an toàn 15s tự tắt nếu mạng đứt hoặc navigation bị hủy
    // KHÔNG dùng 4s vì SSR / TMDb / Wikipedia cold start có thể cần 3.5 - 5s
    safetyTimerRef.current = setTimeout(() => {
      stopLoading();
    }, 15000);
  }, [stopLoading]);

  // 1. Theo dõi chuyển trang (Khi URL Pathname hoặc Query Params thay đổi)
  // Khi URL thay đổi là Next.js đã hoàn thành fetch Server Component và mount màn hình mới,
  // do đó tiến trình kết thúc chính xác ngay lúc màn hình mới xuất hiện.
  useEffect(() => {
    const isUrlChanged = lastUrlRef.current !== currentUrl;
    lastUrlRef.current = currentUrl;

    if (isUrlChanged) {
      if (popStateDelayRef.current) {
        clearTimeout(popStateDelayRef.current);
        popStateDelayRef.current = null;
      }
      if (isRunningRef.current) {
        stopLoading();
      }
    }
  }, [currentUrl, stopLoading]);

  // 2. Bắt sự kiện click toàn trang trên thẻ <a> (Link nội bộ, Tab, Menu, Thẻ phim) để kích hoạt loading NGAY TỨC THÌ (0ms)
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      // Bỏ qua click chuột giữa, chuột phải, phím tắt mở tab mới hoặc event đã bị chặn
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
        return;
      }

      const target = (e.target as HTMLElement)?.closest("a");
      if (!target) return;

      const href = target.getAttribute("href");
      const targetAttr = target.getAttribute("target");

      // Bỏ qua nếu mở tab mới hoặc link ngoài
      if (targetAttr === "_blank" || !href) return;
      if (
        href.startsWith("#") ||
        href.startsWith("javascript:") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:")
      ) {
        return;
      }

      try {
        const url = new URL(href, window.location.href);
        if (url.origin !== window.location.origin) return;

        // Nếu click vào chính URL hiện tại (bao gồm cả query, chuẩn hóa %20 vs +) thì bỏ qua
        const currentFullUrl = normalizeRouteUrl(
          window.location.pathname,
          window.location.search,
        );
        const targetFullUrl = normalizeRouteUrl(url.pathname, url.search);
        if (targetFullUrl === currentFullUrl) return;

        startLoading();
      } catch {}
    };

    const handlePopState = () => {
      if (popStateDelayRef.current) {
        clearTimeout(popStateDelayRef.current);
      }
      // Chờ ngắn để Next.js Router Cache xử lý quay lại tức thì (tránh kẹt "Đang tải..." khi popstate chạy sau lúc URL đã đổi)
      popStateDelayRef.current = setTimeout(() => {
        popStateDelayRef.current = null;
        const nextUrl = normalizeRouteUrl(
          window.location.pathname,
          window.location.search,
        );
        if (nextUrl !== lastUrlRef.current) {
          startLoading();
        } else if (isRunningRef.current) {
          stopLoading();
        }
      }, 80);
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) stopLoading();
    };

    const handleCustomStart = () => startLoading();
    const handleCustomEnd = () => stopLoading();

    document.addEventListener("click", handleDocumentClick, { capture: true, passive: true });
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("app:loading-start", handleCustomStart);
    window.addEventListener("app:loading-end", handleCustomEnd);

    return () => {
      if (popStateDelayRef.current) {
        clearTimeout(popStateDelayRef.current);
        popStateDelayRef.current = null;
      }
      document.removeEventListener("click", handleDocumentClick, { capture: true });
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("app:loading-start", handleCustomStart);
      window.removeEventListener("app:loading-end", handleCustomEnd);
    };
  }, [startLoading, stopLoading]);

  if (!loading && progress === 0) return null;

  return (
    <div
      className="fixed top-[env(safe-area-inset-top,0px)] left-0 right-0 z-[999999] pointer-events-none transition-opacity duration-200"
      style={{ opacity: loading ? 1 : 0 }}
    >
      <div
        className="h-[3px] sm:h-[2.5px] w-full origin-left bg-netflix-red shadow-[0_1px_4px_rgba(229,9,20,0.45)] transition-transform duration-200 ease-out will-change-transform"
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress / 100))})` }}
      />
    </div>
  );
}

export function NavigationProgressBar() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressBarInner />
    </Suspense>
  );
}

export default NavigationProgressBar;
