"use client";

import { useState, useRef, useEffect, useCallback } from "react";

/**
 * Easing: Quartic ease-out — mượt mà, đầm tay, giảm tốc tự nhiên chuẩn Netflix / Apple TV
 */
function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

/**
 * Custom smooth scroll bằng RAF — không phụ thuộc browser native smooth scroll
 * Kiểm soát hoàn toàn duration và easing, nhất quán trên mọi browser/OS
 */
function smoothScrollTo(
  el: HTMLElement,
  targetLeft: number,
  duration = 460,
  animRafRef?: React.MutableRefObject<number | null>
): void {
  if (animRafRef?.current !== null && animRafRef?.current !== undefined) {
    cancelAnimationFrame(animRafRef.current);
    animRafRef.current = null;
  }

  const startLeft = el.scrollLeft;
  const distance = targetLeft - startLeft;
  if (Math.abs(distance) < 1) return;

  // Tắt snap trong lúc animate để không bị override
  const prevSnap = el.style.scrollSnapType;
  el.style.scrollSnapType = "none";

  const startTime = performance.now();

  function step(now: number) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = easeOutQuart(progress);
    el.scrollLeft = startLeft + distance * eased;

    if (progress < 1) {
      const id = requestAnimationFrame(step);
      if (animRafRef) animRafRef.current = id;
    } else {
      el.scrollLeft = targetLeft;
      // Bật lại snap sau khi animation xong
      el.style.scrollSnapType = prevSnap;
      if (animRafRef) animRafRef.current = null;
    }
  }

  const id = requestAnimationFrame(step);
  if (animRafRef) animRafRef.current = id;
}

/**
 * Đặt lại scrollLeft về 0 tức thì mà không bị CSS scroll-snap hoặc scroll-anchoring kéo lệch
 */
function resetScrollToStart(
  el: HTMLElement,
  animRafRef: React.MutableRefObject<number | null>,
  resetRafRef: React.MutableRefObject<number | null>,
  onSettled?: () => void
): void {
  if (animRafRef.current !== null) {
    cancelAnimationFrame(animRafRef.current);
    animRafRef.current = null;
  }
  if (resetRafRef.current !== null) {
    cancelAnimationFrame(resetRafRef.current);
    resetRafRef.current = null;
  }

  const prevSnap = el.style.scrollSnapType;
  el.style.scrollSnapType = "none";
  el.scrollLeft = 0;

  resetRafRef.current = requestAnimationFrame(() => {
    resetRafRef.current = null;
    if (el.isConnected) {
      el.scrollLeft = 0;
      el.style.scrollSnapType = prevSnap;
      onSettled?.();
    }
  });
}

export interface UseCarouselScrollOptions {
  /**
   * Tùy chọn reset cuộn về 0 khi trigger thay đổi (ví dụ: đổi tab hoặc danh mục)
   */
  resetTrigger?: unknown;
  /**
   * Tùy chọn theo dõi dữ liệu thay đổi để kiểm tra lại biên cuộn mà không reset về 0 (ví dụ: items tải xong)
   */
  watchTrigger?: unknown;
  /**
   * Tỷ lệ cuộn mặc định theo chiều rộng container (mặc định: 0.82 nếu không tìm thấy card con)
   */
  defaultStepRatio?: number;
  /**
   * Class selector của thẻ con để tính bước nhảy scroll chính xác (mặc định: '.snap-start')
   */
  cardSelector?: string;
  /**
   * Khoảng đệm phát hiện chạm biên (mặc định: 8px)
   */
  boundaryThreshold?: number;
}

export function useCarouselScroll<T extends HTMLElement = HTMLDivElement>(
  options: UseCarouselScrollOptions = {}
) {
  const {
    resetTrigger,
    watchTrigger,
    defaultStepRatio = 0.82,
    cardSelector = ".snap-start",
    boundaryThreshold = 8,
  } = options;

  const scrollRef = useRef<T | null>(null);
  const rafRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);
  const resetRafRef = useRef<number | null>(null);
  const prevResetTriggerRef = useRef<unknown>(resetTrigger);
  const prevWatchTriggerRef = useRef<unknown>(watchTrigger);
  const pendingResetRef = useRef<boolean>(false);

  // Trạng thái hiển thị mũi tên trái / phải
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  /**
   * Kiểm tra chính xác container có thể cuộn sang trái / sang phải hay không
   */
  const checkScroll = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = scrollRef.current;
      if (!el) return;

      const { scrollLeft, scrollWidth, clientWidth } = el;
      const maxScroll = Math.max(0, scrollWidth - clientWidth);

      // Nếu chiều dài nội dung chưa tràn container (hoặc đang tải rỗng)
      if (maxScroll <= 4) {
        setCanScrollLeft(false);
        setCanScrollRight(false);
        return;
      }

      const isAtStart = scrollLeft <= boundaryThreshold;
      const isAtEnd = scrollLeft >= maxScroll - boundaryThreshold;

      setCanScrollLeft(!isAtStart);
      setCanScrollRight(!isAtEnd);
    });
  }, [boundaryThreshold]);

  // 1 & 2. Reset scroll về đầu khi resetTrigger thay đổi (kể cả khi watchTrigger trả về bất đồng bộ sau fetch)
  useEffect(() => {
    const resetChanged =
      resetTrigger !== undefined && !Object.is(resetTrigger, prevResetTriggerRef.current);
    const watchChanged = !Object.is(watchTrigger, prevWatchTriggerRef.current);

    if (resetChanged) {
      prevResetTriggerRef.current = resetTrigger;
      pendingResetRef.current = true;
      if (scrollRef.current) {
        resetScrollToStart(scrollRef.current, animRafRef, resetRafRef, checkScroll);
      }
    }

    if (watchChanged) {
      prevWatchTriggerRef.current = watchTrigger;
      if (pendingResetRef.current && scrollRef.current) {
        pendingResetRef.current = false;
        resetScrollToStart(scrollRef.current, animRafRef, resetRafRef, checkScroll);
      }
    }

    checkScroll();
  }, [resetTrigger, watchTrigger, checkScroll]);

  // 3. Tối ưu theo dõi kích thước và sự kiện cuộn nhẹ nhàng (chuẩn Netflix / Apple TV)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    checkScroll();

    // ResizeObserver: Bắt kịp thay đổi kích thước màn hình / container khi thay đổi layout
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        checkScroll();
      });
      resizeObserver.observe(el);
    }

    // Lắng nghe sự kiện scroll của người dùng
    const onScroll = () => {
      checkScroll();
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("scrollend", checkScroll, { passive: true });

    const checkRaf = rafRef;
    const scrollAnimRaf = animRafRef;
    const scrollResetRaf = resetRafRef;

    return () => {
      if (checkRaf.current !== null) {
        cancelAnimationFrame(checkRaf.current);
      }
      if (scrollAnimRaf.current !== null) {
        cancelAnimationFrame(scrollAnimRaf.current);
      }
      if (scrollResetRaf.current !== null) {
        cancelAnimationFrame(scrollResetRaf.current);
      }
      if (resizeObserver) resizeObserver.disconnect();
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("scrollend", checkScroll);
    };
  }, [checkScroll]);

  /**
   * Hiệu ứng trượt cinema mượt mà, căn chỉnh chuẩn thẻ phim (Pixel-Perfect Card Snap)
   * Sử dụng Native GPU Compositor Scroll mượt mà 60/120fps, không khựng hình hay giật lag.
   */
  const handleScroll = useCallback(
    (direction: "left" | "right") => {
      const el = scrollRef.current;
      if (!el) return;

      const { scrollLeft, scrollWidth, clientWidth } = el;
      const maxScroll = Math.max(0, scrollWidth - clientWidth);
      if (maxScroll <= 0) return;

      const standardStep = Math.max(200, Math.floor(clientWidth * (defaultStepRatio || 0.75)));

      const cards = cardSelector
        ? Array.from(el.querySelectorAll<HTMLElement>(cardSelector))
        : [];

      let targetScroll = scrollLeft;

      if (cards.length > 0) {
        // Dùng offsetLeft thay getBoundingClientRect() — không gây forced reflow
        const paddingLeft = 16; // px-4 mặc định
        const cardPositions = cards
          .map((card) => Math.round(card.offsetLeft - paddingLeft))
          .filter((pos) => !isNaN(pos) && pos >= 0);

        if (direction === "right") {
          // Khi trượt sang phải: lướt qua khoảng 75% màn hình và đáp nhẹ vào thẻ gần nhất
          const targetThreshold = scrollLeft + standardStep;
          const forwardCards = cardPositions.filter((pos) => pos > scrollLeft + 24);

          if (forwardCards.length > 0) {
            let best = forwardCards[0];
            let minDiff = Math.abs(best - targetThreshold);
            for (const pos of forwardCards) {
              const diff = Math.abs(pos - targetThreshold);
              if (diff < minDiff) {
                minDiff = diff;
                best = pos;
              }
            }
            targetScroll = best;
          } else {
            targetScroll = maxScroll;
          }
        } else {
          // Khi trượt sang trái: lùi lại standardStep
          const targetThreshold = Math.max(0, scrollLeft - standardStep);
          const backwardCards = cardPositions.filter((pos) => pos < scrollLeft - 24);

          if (targetThreshold <= boundaryThreshold || backwardCards.length === 0) {
            targetScroll = 0;
          } else {
            let best = backwardCards[backwardCards.length - 1];
            let minDiff = Math.abs(best - targetThreshold);
            for (const pos of backwardCards) {
              const diff = Math.abs(pos - targetThreshold);
              if (diff < minDiff) {
                minDiff = diff;
                best = pos;
              }
            }
            targetScroll = best;
          }
        }
      } else {
        targetScroll =
          direction === "right"
            ? Math.min(maxScroll, scrollLeft + standardStep)
            : Math.max(0, scrollLeft - standardStep);
      }

      // Giới hạn trong phạm vi cho phép
      targetScroll = Math.max(0, Math.min(maxScroll, Math.round(targetScroll)));

      // Custom smooth scroll — ease-out cubic 300ms, không phụ thuộc browser native
      smoothScrollTo(el, targetScroll, 460, animRafRef);

      // Tự động kiểm tra cập nhật lại trạng thái mũi tên
      setTimeout(checkScroll, 350);
      setTimeout(checkScroll, 600);
    },
    [cardSelector, defaultStepRatio, boundaryThreshold, checkScroll]
  );

  return {
    scrollRef,
    canScrollLeft,
    canScrollRight,
    checkScroll,
    handleScroll,
  };
}

export default useCarouselScroll;
