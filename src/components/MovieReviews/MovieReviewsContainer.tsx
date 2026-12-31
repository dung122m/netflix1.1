"use client";

import React from "react";
import { MovieCommentsSection } from "./MovieCommentsSection";
import { useWatchController } from "@/components/cinema/WatchController";

export interface MovieReviewsContainerProps {
  movieSlug: string;
  movieTitle: string;
  currentEpisodeSlug?: string;
  currentEpisodeName?: string;
  isSeries?: boolean;
  tmdbId?: string | number | null;
  tmdbType?: string | null;
}

export const MovieReviewsContainer: React.FC<MovieReviewsContainerProps> = ({
  movieSlug,
  movieTitle,
  currentEpisodeSlug: propEpisodeSlug,
  currentEpisodeName: propEpisodeName,
  isSeries: propIsSeries,
}) => {
  const watchContext = useWatchController();
  const currentEpisodeSlug = watchContext?.activeEpisode?.slug || propEpisodeSlug;
  const currentEpisodeName = watchContext?.activeEpisode?.name || propEpisodeName;
  const isSeries =
    watchContext?.isSeries ??
    ((watchContext?.episodes?.length ?? 0) > 1 || Boolean(propIsSeries));

  return (
    <div className="py-5 sm:py-6 space-y-4">
      <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
        Bình Luận
      </h2>

      <MovieCommentsSection
        movieSlug={movieSlug}
        movieTitle={movieTitle}
        currentEpisodeSlug={currentEpisodeSlug}
        currentEpisodeName={currentEpisodeName}
        isSeries={isSeries}
        hideOuterCard={true}
      />
    </div>
  );
};
