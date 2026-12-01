"use client";

import React from "react";
import { MediaCard } from "@/components/browse/MediaCard";
import { MOVIE_CARD_TOKENS } from "@/lib/cardDimensions";

export interface NumberedRankCardProps {
  rank: number;
  slug: string;
  title: string;
  origin_name?: string;
  poster_url?: string;
  thumb_url?: string;
  year?: string | number;
  quality?: string;
  secondaryTag?: string;
  priority?: boolean;
  theme?: "red" | "amber";
  type?: string;
  tmdbId?: string | number;
}

const NumberedRankCardInner: React.FC<NumberedRankCardProps> = ({
  rank,
  slug,
  title,
  origin_name,
  poster_url,
  thumb_url,
  year,
  quality,
  secondaryTag,
  priority = false,
  theme: _theme = "red",
  type,
  tmdbId,
}) => {
  return (
    <div className="flex-none relative snap-start group/card select-none">
      <div className="flex items-start relative group-hover/card:scale-[1.025] group-hover/card:-translate-y-1 transition-transform duration-200 ease-out motion-reduce:transform-none">
        {/* SỐ THỨ TỰ BẢNG XẾP HẠNG (RANK) */}
        <div
          aria-hidden="true"
          className={`flex items-end ${
            rank >= 10
              ? MOVIE_CARD_TOKENS.ranked.numberColDouble
              : MOVIE_CARD_TOKENS.ranked.numberCol
          } relative z-0 pointer-events-none select-none shrink-0 overflow-visible`}
        >
          {rank >= 10 ? (
            <span
              className="font-black leading-none text-transparent select-none text-[72px] sm:text-[98px] md:text-[116px] inline-flex items-baseline"
              style={{
                WebkitTextStroke: "2px rgba(255, 255, 255, 0.28)",
              }}
            >
              <span className="shrink-0">{String(rank)[0]}</span>
              <span className="shrink-0 -ml-1 sm:-ml-1.5 md:-ml-2">{String(rank)[1]}</span>
            </span>
          ) : (
            <span
              className="font-black leading-none text-transparent select-none text-[90px] sm:text-[125px] md:text-[145px] tracking-tighter"
              style={{
                WebkitTextStroke:
                  rank === 1
                    ? "3px var(--accent-color, #e50914)"
                    : rank === 2
                      ? "3px #d4d4d8"
                      : rank === 3
                        ? "3px #a1a1aa"
                        : "2px rgba(255, 255, 255, 0.24)",
              }}
            >
              {rank}
            </span>
          )}
        </div>

        {/* CỘT POSTER + METADATA DÙNG CHUNG MediaCard */}
        <div className={`relative z-10 ${MOVIE_CARD_TOKENS.ranked.posterWidth} shrink-0 min-w-0`}>
          <MediaCard
            slug={slug}
            title={title}
            origin_name={origin_name}
            posterUrl={poster_url}
            thumbUrl={thumb_url}
            year={year}
            quality={quality}
            secondaryTag={secondaryTag}
            priority={priority}
            itemType={type === "series" ? "series" : "movie"}
            type_name={type}
            tmdbId={tmdbId}
            showQuickActions={false}
            disableHoverLift={true}
          />
        </div>
      </div>
    </div>
  );
};

export const NumberedRankCard = React.memo(NumberedRankCardInner);
export default NumberedRankCard;
