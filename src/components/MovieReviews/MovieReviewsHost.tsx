"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { MovieReviewsContainerProps } from "./MovieReviewsContainer";

const ReviewsPlaceholder = () => (
  <div
    className="w-full py-12 flex flex-col items-center justify-center gap-3 text-zinc-500 min-h-[220px]"
    aria-label="Đang tải khu vực bình luận"
  >
    <div className="w-8 h-8 rounded-full border-2 border-white/10 border-t-netflix-red animate-spin" />
    <span className="text-xs text-zinc-400 font-medium">Đang tải bình luận...</span>
  </div>
);

const MovieReviewsContainer = dynamic<MovieReviewsContainerProps>(
  () => import("./MovieReviewsContainer").then((m) => m.MovieReviewsContainer),
  {
    ssr: false,
    loading: () => <ReviewsPlaceholder />,
  }
);

export function MovieReviewsHost(props: MovieReviewsContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldMount, setShouldMount] = useState(false);

  useEffect(() => {
    if (shouldMount) return;

    if (typeof window !== "undefined") {
      const hash = window.location.hash;
      const search = window.location.search;
      if (
        hash === "#section-reviews" ||
        hash.startsWith("#comment-") ||
        search.includes("highlightComment=")
      ) {
        setShouldMount(true);
        return;
      }
    }

    const target = containerRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      setShouldMount(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldMount(true);
          observer.disconnect();
        }
      },
      { rootMargin: "350px 0px" }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [shouldMount]);

  if (!shouldMount) {
    return (
      <div ref={containerRef} className="py-6 sm:py-8">
        <ReviewsPlaceholder />
      </div>
    );
  }

  return <MovieReviewsContainer {...props} />;
}
