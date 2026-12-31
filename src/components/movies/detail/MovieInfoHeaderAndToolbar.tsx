import { ShareButton } from "@/components/ui/ShareButton";
import { WatchlistButton } from "@/components/movies/WatchlistButton";
import { AddToCollectionButton } from "@/components/Collections/AddToCollectionButton";
import { ActiveEpisodeBadge } from "@/components/movies/ActiveEpisodeBadge";
import { TrailerModal } from "@/components/modals/TrailerModal";

interface MovieInfoHeaderAndToolbarProps {
  movieSlug: string;
  title: string;
  originName?: string;
  activeEpisodeName?: string;
  isTrailerOnly: boolean;
  quality?: string;
  year?: number | string;
  cleanDuration: string;
  lang?: string;
  tmdbScore?: number;
  tmdbVotesText: string;
  imdbScore?: number;
  imdbVotesText: string;
  isChieuRap: boolean;
  isCompleted: boolean;
  viewCount?: number;
  effectiveTrailerUrl: string;
  bestImagePoster: string;
  primaryCategoryName?: string;
  isSeries: boolean;
  hasProgress: boolean;
  currentEpNum: number;
  totalEpNum: number;
  progressPercent: number;
  showtimes?: string;
  notify?: string;
}

export function MovieInfoHeaderAndToolbar({
  movieSlug,
  title,
  originName,
  activeEpisodeName,
  isTrailerOnly,
  quality,
  year,
  cleanDuration,
  lang,
  tmdbScore,
  tmdbVotesText,
  imdbScore,
  imdbVotesText,
  isChieuRap,
  isCompleted,
  viewCount,
  effectiveTrailerUrl,
  bestImagePoster,
  primaryCategoryName,
  isSeries,
  hasProgress,
  currentEpNum,
  totalEpNum,
  progressPercent,
  showtimes,
  notify,
}: MovieInfoHeaderAndToolbarProps) {
  const movieActionPayload = {
    slug: movieSlug,
    title,
    poster: bestImagePoster,
    year,
    quality,
    category: primaryCategoryName,
    itemType: (isSeries ? "series" : "movie") as "series" | "movie",
    seriesSlug: movieSlug,
    seriesTitle: title,
  };

  return (
    <div className="space-y-3.5 sm:space-y-4 pt-3 pb-6 border-b border-white/[0.08]">
      {/* TIÊU ĐỀ PHIM & TÊN GỐC */}
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-white tracking-tight leading-tight">
          {title}
        </h1>

        {originName &&
          originName.trim().toLowerCase() !== title.trim().toLowerCase() && (
            <p className="text-xs sm:text-sm text-zinc-400 font-medium italic">
              {originName}
            </p>
          )}
      </div>

      {/* THÔNG TIN PHIM TINH GỌN (TÁCH HÀNG BADGE & HÀNG TEXT ĐỂ KHÔNG RỚT DẤU · TRÊN MOBILE) */}
      <div className="space-y-2 text-xs text-zinc-300 font-medium">
        <div className="flex flex-wrap items-center gap-1.5">
          <ActiveEpisodeBadge
            initialEpisodeName={activeEpisodeName}
            isTrailerOnly={isTrailerOnly}
          />
          <span className="rounded bg-white/[0.12] px-2 py-0.5 text-[11px] font-bold text-white uppercase tracking-wider">
            {quality || "HD"}
          </span>
          {tmdbScore && tmdbScore > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-zinc-200 font-sans tabular-nums">
              <span className="text-[10px] font-bold tracking-tight text-zinc-400">TMDB</span>
              <span>{tmdbScore.toFixed(1)}</span>
              {tmdbVotesText && (
                <span className="text-zinc-500 text-[10px] font-normal">({tmdbVotesText})</span>
              )}
            </span>
          ) : null}
          {imdbScore && imdbScore > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-zinc-200 font-sans tabular-nums">
              <span className="text-[10px] font-bold tracking-tight text-zinc-400">IMDb</span>
              <span>{imdbScore.toFixed(1)}</span>
              {imdbVotesText && (
                <span className="text-zinc-500 text-[10px] font-normal">({imdbVotesText})</span>
              )}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-zinc-300 font-sans tabular-nums">
          {[
            year ? String(year) : "",
            cleanDuration || "",
            lang || "",
            isChieuRap ? "Chiếu Rạp" : "",
            isCompleted && (isSeries || totalEpNum > 1)
              ? totalEpNum > 1
                ? `Trọn bộ ${totalEpNum} tập`
                : "Trọn bộ"
              : "",
            viewCount !== undefined && viewCount > 500
              ? `${viewCount >= 1000 ? `${(viewCount / 1000).toFixed(1)}k` : viewCount} lượt xem`
              : "",
          ]
            .filter(Boolean)
            .map((meta, idx) => (
              <span key={`${meta}-${idx}`} className="inline-flex items-center gap-2">
                {idx > 0 && <span className="text-zinc-600" aria-hidden="true">·</span>}
                <span className={meta.endsWith("lượt xem") ? "text-zinc-400 font-normal" : undefined}>
                  {meta}
                </span>
              </span>
            ))}
        </div>
      </div>

      {/* THANH NÚT TÁC VỤ (1 HÀNG NGANG DUY NHẤT, ĐỒNG BỘ 1 KIỂU PILL) */}
      <div className="mt-3 sm:mt-4 pt-3 border-t border-white/[0.06] w-full min-w-0">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden w-full min-w-0">
          {effectiveTrailerUrl && (
            <TrailerModal
              trailerUrl={effectiveTrailerUrl}
              title={title}
              triggerClassName="inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12] hover:text-white px-3 sm:px-3.5 h-9 text-xs sm:text-sm font-medium transition-colors active:scale-95 cursor-pointer flex-shrink-0 whitespace-nowrap"
            />
          )}

          <WatchlistButton
            movie={movieActionPayload}
            label={isSeries ? "Lưu phim" : undefined}
            mobileLabel="Lưu"
          />

          <AddToCollectionButton
            movie={movieActionPayload}
            label={isSeries ? "Bộ sưu tập" : undefined}
            mobileLabel="Sưu tập"
          />

          <ShareButton title={title} />
        </div>
      </div>

      {/* TIẾN ĐỘ PHÁT SÓNG (DÀNH CHO PHIM BỘ ĐANG CHIẾU) */}
      {hasProgress && !isCompleted && (
        <div className="mt-3 rounded-2xl bg-zinc-900/60 p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between text-xs sm:text-sm mb-2">
            <span className="text-zinc-300 font-medium">Tiến độ phát sóng:</span>
            <span className="text-white font-bold">
              {currentEpNum} / {totalEpNum} tập ({progressPercent}%)
            </span>
          </div>
          <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
            <div
              className="bg-netflix-red h-full rounded-full transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* LỊCH CHIẾU & THÔNG BÁO (CHỮ PHẲNG, ẨN LỊCH CHIẾU KHI PHIM ĐÃ TRỌN BỘ) */}
      {((!isCompleted && showtimes) || notify) && (
        <div className="mt-2.5 space-y-1 text-xs text-zinc-400">
          {!isCompleted && showtimes && (
            <p>
              <span className="text-zinc-300 font-medium">Lịch phát sóng:</span>{" "}
              {showtimes}
            </p>
          )}
          {notify && (
            <p>
              <span className="text-zinc-300 font-medium">Thông báo:</span>{" "}
              {notify}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

