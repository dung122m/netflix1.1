"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cleanHtmlText } from "@/lib/cleanHtml";

interface MovieSynopsisProps {
  synopsis: string;
  originName?: string;
}

export function MovieSynopsis({ synopsis: rawSynopsis, originName: _originName }: MovieSynopsisProps) {
  const [expanded, setExpanded] = useState(false);
  const synopsis = cleanHtmlText(rawSynopsis);
  const isLong = synopsis.length > 280;

  return (
    <section className="relative w-full" aria-labelledby="synopsis-heading">
      <div className="mb-2.5 min-w-0">
        <h2
          id="synopsis-heading"
          className="text-base sm:text-lg font-bold text-white tracking-wide truncate"
        >
          Nội dung phim
        </h2>
      </div>

      <p
        id="movie-synopsis-text"
        className={`text-zinc-300 text-sm sm:text-base leading-relaxed max-w-3xl sm:max-w-4xl font-normal ${
          !expanded && isLong ? "line-clamp-3" : ""
        }`}
      >
        {synopsis}
      </p>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-controls="movie-synopsis-text"
          className="mt-1.5 inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer outline-none"
        >
          <span>{expanded ? "Thu gọn" : "Xem thêm"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      )}
    </section>
  );
}

export default MovieSynopsis;
