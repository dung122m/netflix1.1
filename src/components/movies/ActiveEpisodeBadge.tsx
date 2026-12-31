"use client";

import React from "react";
import { useWatchController } from "@/components/cinema/WatchController";
import { formatEpisodeName } from "@/lib/formatEpisode";

interface ActiveEpisodeBadgeProps {
  initialEpisodeName?: string;
  isTrailerOnly?: boolean;
}

export const ActiveEpisodeBadge: React.FC<ActiveEpisodeBadgeProps> = ({
  initialEpisodeName,
  isTrailerOnly: propIsTrailerOnly = false,
}) => {
  const watchContext = useWatchController();
  const isTrailerOnly = watchContext?.isTrailerOnly ?? propIsTrailerOnly;
  const activeEpisode = watchContext?.activeEpisode;
  const epName = activeEpisode?.name || initialEpisodeName;

  return (
    <span className="inline-flex items-center h-[22px] px-2 rounded bg-netflix-red/15 text-rose-200 font-bold text-[11px] flex-shrink-0">
      {isTrailerOnly ? "Trailer" : formatEpisodeName(epName, "Tập 1")}
    </span>
  );
};

export const EpisodeCountBadge: React.FC<{ initialCount?: number; isTrailerOnly?: boolean }> = ({
  initialCount = 0,
  isTrailerOnly: propIsTrailerOnly = false,
}) => {
  const watchContext = useWatchController();
  const isTrailerOnly = watchContext?.isTrailerOnly ?? propIsTrailerOnly;
  const count = watchContext?.episodes?.length ?? initialCount;

  return (
    <span className="text-xs px-3 py-1 rounded-full bg-zinc-800/90 text-zinc-300 font-bold shadow-sm backdrop-blur-md transition-all">
      {isTrailerOnly || count === 0 ? "Trailer" : `${count} tập`}
    </span>
  );
};

export default ActiveEpisodeBadge;
