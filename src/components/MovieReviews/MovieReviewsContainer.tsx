"use client";

import React from "react";
import { MovieCommentsSection } from "./MovieCommentsSection";
import { useWatchController } from "@/components/cinema/WatchController";

export interface MovieReviewsContainerProps {
  movieSlug: string;
  movieTitle: string;
  currentEpisodeSlug?: string;
  currentEpisodeName?: string;
  tmdbId?: string | number | null;
  tmdbType?: string | null;
}

export const MovieReviewsContainer: React.FC<MovieReviewsContainerProps> = ({
  movieSlug,
  movieTitle,
  currentEpisodeSlug: propEpisodeSlug,
  currentEpisodeName: propEpisodeName,
}) => {
  const watchContext = useWatchController();
  const currentEpisodeSlug = watchContext?.activeEpisode?.slug || propEpisodeSlug;
  const currentEpisodeName = watchContext?.activeEpisode?.name || propEpisodeName;

  return (
    <div className="py-6 sm:py-8 space-y-6">
      <div className="pb-5 sm:pb-6 border-b border-white/[0.08]">
        <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
          Bình Luận
        </h2>
        <p className="text-xs sm:text-sm text-zinc-400 mt-1">
          Thảo luận và chia sẻ cảm nhận về &quot;{movieTitle}&quot;
        </p>
      </div>

      <MovieCommentsSection
        movieSlug={movieSlug}
        movieTitle={movieTitle}
        currentEpisodeSlug={currentEpisodeSlug}
        currentEpisodeName={currentEpisodeName}
        hideOuterCard={true}
      />
    </div>
  );
};
