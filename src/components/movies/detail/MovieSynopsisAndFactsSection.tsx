import React from "react";
import Link from "next/link";
import { MovieSynopsis } from "@/components/movies/MovieSynopsis";
import { ActorChipClient } from "@/components/actors/ActorChipClient";
import { NamedSlugItem } from "@/services/movies/detailPageData";

interface MovieSynopsisAndFactsSectionProps {
  description: string;
  originName?: string;
  altNames: string[];
  formattedModified: string | null;
  categoryList: NamedSlugItem[];
  countryList: NamedSlugItem[];
  directorList: string[];
  actorCount: number;
  castSlot?: React.ReactNode;
}

export function MovieSynopsisAndFactsSection({
  description,
  originName,
  altNames,
  formattedModified,
  categoryList,
  countryList,
  directorList,
  actorCount: _actorCount,
  castSlot,
}: MovieSynopsisAndFactsSectionProps) {
  const normalizedOrigin = (originName || "").trim().toLowerCase();
  const uniqueAltNames = Array.from(
    new Set(
      altNames
        .map((n) => n?.trim())
        .filter((n): n is string => Boolean(n && n.toLowerCase() !== normalizedOrigin))
    )
  );

  return (
    <div
      id="section-info"
      className="scroll-mt-[116px] sm:scroll-mt-[124px] space-y-4 py-6 border-b border-white/[0.08]"
    >
      <MovieSynopsis synopsis={description} originName={originName} />

      {/* KHỐI THÔNG TIN PHIM PHẲNG, LIỀN MẠCH (KHÔNG LỒNG HỘP NỀN XÁM) */}
      {(categoryList.length > 0 ||
        countryList.length > 0 ||
        directorList.length > 0 ||
        uniqueAltNames.length > 0 ||
        formattedModified ||
        castSlot) && (
          <div className="mt-4 pt-4 border-t border-white/[0.06] space-y-3 text-xs sm:text-sm">
            {/* THỂ LOẠI */}
            {categoryList.length > 0 && (
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-zinc-500 font-medium min-w-[78px] flex-shrink-0 text-xs">
                  Thể loại
                </span>
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-zinc-200 text-xs sm:text-sm">
                  {categoryList.map((cat, idx) => (
                    <React.Fragment key={cat.slug || idx}>
                      {idx > 0 && <span className="text-zinc-600" aria-hidden="true">·</span>}
                      <Link
                        prefetch={false}
                        href={
                          cat.slug
                            ? `/browse?category=${cat.slug}`
                            : `/browse?keyword=${encodeURIComponent(cat.name)}`
                        }
                        className="text-zinc-300 hover:text-white transition-colors cursor-pointer"
                      >
                        {cat.name}
                      </Link>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {/* QUỐC GIA */}
            {countryList.length > 0 && (
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-zinc-500 font-medium min-w-[78px] flex-shrink-0 text-xs">
                  Quốc gia
                </span>
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-zinc-200 text-xs sm:text-sm">
                  {countryList.map((cnt, idx) => (
                    <React.Fragment key={cnt.slug || idx}>
                      {idx > 0 && <span className="text-zinc-600" aria-hidden="true">·</span>}
                      <Link
                        prefetch={false}
                        href={
                          cnt.slug
                            ? `/browse?country=${cnt.slug}`
                            : `/browse?keyword=${encodeURIComponent(cnt.name)}`
                        }
                        className="text-zinc-300 hover:text-white transition-colors cursor-pointer"
                      >
                        {cnt.name}
                      </Link>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {/* ĐẠO DIỄN */}
            {directorList.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-zinc-500 font-medium min-w-[78px] flex-shrink-0 text-xs">
                  Đạo diễn
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {directorList.slice(0, 4).map((d, idx) => (
                    <ActorChipClient key={idx} name={d} isDirector={true} />
                  ))}
                </div>
              </div>
            )}

            {/* TÊN GỌI KHÁC (ĐÃ LỌC TRÙNG VÀ BỎ TÊN GỐC ĐÃ HIỂN THỊ) */}
            {uniqueAltNames.length > 0 && (
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-zinc-500 font-medium min-w-[78px] flex-shrink-0 text-xs">
                  Tên gọi khác
                </span>
                <span className="text-zinc-300 font-normal leading-relaxed text-xs">
                  {uniqueAltNames.slice(0, 3).join(" · ")}
                  {uniqueAltNames.length > 3 && (
                    <span className="text-zinc-500 text-[11px] ml-1.5 font-normal">
                      (+{uniqueAltNames.length - 3} tên khác)
                    </span>
                  )}
                </span>
              </div>
            )}

            {/* THỜI GIAN CẬP NHẬT GẦN NHẤT */}
            {formattedModified && (
              <div className="text-[11px] text-zinc-500">
                Cập nhật gần nhất: {formattedModified}
              </div>
            )}

            {/* DIỄN VIÊN & VAI DIỄN */}
            {castSlot && (
              <div className="pt-4 border-t border-white/[0.06]">{castSlot}</div>
            )}
          </div>
        )}
    </div>
  );
}

