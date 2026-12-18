"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { CarouselContainer } from "@/components/ui/CarouselContainer";
import type { TmdbCastMember } from "@/services/tmdbService";
import { ActorAvatar } from "@/components/actors/ActorAvatar";
import { FavoriteActorButton } from "@/components/actors/FavoriteActorButton";
import { normalizeForMatch, cleanCountryName, isAsianScript } from "@/lib/stringUtils";
import { toVietnameseTitleCase, getActorSynonyms } from "@/services/actor/actorAliasResolver";

export interface MovieCastGalleryProps {
  cast?: TmdbCastMember[];
  fallbackActors?: string[];
  isLoading?: boolean;
}

interface ProcessedCastItem {
  id: string | number;
  name: string;
  character?: string;
  avatarUrl?: string | null;
  href: string;
  slug: string;
  country?: string;
}

function toActorSlug(name: string): string {
  const norm = normalizeForMatch(name).replace(/\s+/g, "-");
  return norm ? encodeURIComponent(norm) : "";
}

export const MovieCastGallery: React.FC<MovieCastGalleryProps> = ({
  cast = [],
  fallbackActors = [],
  isLoading = false,
}) => {


  // Chuẩn hóa danh sách diễn viên hiển thị: ưu tiên cast TMDB (có ID), nếu không có thì dùng fallbackActors (chỉ có tên)
  const displayItems = useMemo<ProcessedCastItem[]>(() => {
    if (cast && cast.length > 0) {
      return cast.map((c) => {
        const isAsian = isAsianScript(c.name);
        const latinOriginal =
          c.original_name &&
            !isAsianScript(c.original_name) &&
            /[a-zA-Z]/.test(c.original_name) &&
            !/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(c.original_name)
            ? toVietnameseTitleCase(c.original_name)
            : undefined;

        const asianOriginal =
          !isAsian && c.original_name && isAsianScript(c.original_name)
            ? c.original_name.trim()
            : undefined;

        const displayName =
          isAsian && latinOriginal
            ? `${toVietnameseTitleCase(c.name)} (${latinOriginal})`
            : asianOriginal
              ? `${toVietnameseTitleCase(c.name)} (${asianOriginal})`
              : toVietnameseTitleCase(c.name);

        const slug = toActorSlug(c.name);
        const href =
          typeof c.id === "number"
            ? slug
              ? `/dien-vien/${c.id}-${slug}`
              : `/dien-vien/${c.id}`
            : `/dien-vien/${slug || "nghe-si"}`;
        return {
          id: c.id,
          name: displayName,
          character: c.character || undefined,
          avatarUrl: c.profile_path || null,
          href,
          slug: typeof c.id === "number" ? (slug ? `${c.id}-${slug}` : `${c.id}`) : slug || "nghe-si",
          country: cleanCountryName(getActorSynonyms(c.name)?.country) || undefined,
        };
      });
    }

    if (fallbackActors && fallbackActors.length > 0) {
      return fallbackActors
        .map((name) => name.trim())
        .filter(Boolean)
        .slice(0, 16)
        .map((name, idx) => {
          const slug = toActorSlug(name);
          return {
            id: `fb-${idx}-${name}`,
            name: toVietnameseTitleCase(name),
            avatarUrl: null,
            href: `/dien-vien/${slug || "nghe-si"}`,
            slug: slug || "nghe-si",
            country: cleanCountryName(getActorSynonyms(name)?.country) || undefined,
          };
        });
    }

    return [];
  }, [cast, fallbackActors]);

  if (isLoading) {
    return (
      <div className="space-y-3 select-none animate-pulse">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex items-center justify-center w-5 h-5 rounded-md bg-zinc-800/60" />
            <div className="h-4 w-32 bg-zinc-800/60 rounded" />
          </div>
        </div>
        <div className="flex gap-2.5 overflow-hidden">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="w-[88px] sm:w-[96px] md:w-[104px] shrink-0 space-y-2"
            >
              <div className="w-full aspect-2/3 bg-zinc-800/50 rounded-xl" />
              <div className="h-3 w-3/4 bg-zinc-800/40 rounded" />
              <div className="h-2.5 w-1/2 bg-zinc-800/30 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (displayItems.length === 0) {
    return (
      <div className="space-y-3 select-none">
        {/* SECTION HEADER */}
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-100">
            Diễn viên & Vai diễn
          </h3>
          <span className="text-[11px] text-zinc-500 font-medium">
            Đang cập nhật
          </span>
        </div>

        {/* REFINED PLACEHOLDER */}
        <div className="py-3 px-4 rounded-xl bg-zinc-900/40 text-xs text-zinc-400">
          <span>Thông tin dàn diễn viên đang được cập nhật từ nhà phát hành.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 select-none">
      {/* SECTION HEADER */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-zinc-100">
          Diễn viên &amp; Vai diễn
        </h3>
        <span className="text-[11px] text-zinc-400 font-medium font-sans tabular-nums">
          {displayItems.length} diễn viên
        </span>
      </div>

      {/* CAROUSEL WRAPPER */}
      <CarouselContainer
        resetTrigger={displayItems}
        watchTrigger={displayItems}
        cardSelector=".snap-start"
        boundaryThreshold={5}
        navOffsetClass="top-[39%]"
        leftAriaLabel="Cuộn danh sách diễn viên sang trái"
        rightAriaLabel="Cuộn danh sách diễn viên sang phải"
        className="gap-2.5 sm:gap-3 py-0.5 px-0.5 scroll-pl-0.5"
      >
        {displayItems.map((actor) => (
          <div
            key={actor.id}
            className="group/card relative flex-none w-[104px] sm:w-[116px] md:w-[126px] flex flex-col text-left snap-start select-none"
          >
            {/* ẢNH AVATAR CHÂN DUNG 3:4 VỚI FALLBACK CAO CẤP */}
            <div className="relative isolate transform-gpu aspect-[3/4] w-full rounded-xl bg-zinc-900 overflow-hidden">
              <Link
                href={actor.href}
                prefetch={false}
                aria-label={`Xem hồ sơ & phim của ${actor.name}${actor.character ? ` (Vai: ${actor.character})` : ""}`}
                className="block absolute inset-0 z-0 rounded-xl cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <ActorAvatar
                  name={actor.name}
                  avatarUrl={actor.avatarUrl}
                  shape="card"
                  imageClassName="object-[center_20%] group-hover/card:scale-[1.03]"
                  sizes="(max-width: 640px) 108px, 130px"
                />
              </Link>

              {/* QUICK FAVORITE BUTTON: Nằm ngoài <Link> để hợp lệ HTML; luôn hiện trên mobile hoặc khi đã thích */}
              <div className="absolute top-1.5 right-1.5 z-10 pointer-events-auto">
                <FavoriteActorButton
                  id={actor.id}
                  name={actor.name}
                  slug={actor.slug}
                  avatarUrl={actor.avatarUrl}
                  country={actor.country}
                  variant="icon"
                  className="w-7 h-7 !p-0 opacity-100 sm:opacity-0 sm:group-hover/card:opacity-100 focus-visible:opacity-100 transition-opacity duration-200"
                />
              </div>
            </div>

            {/* TÊN DIỄN VIÊN & NHÂN VẬT */}
            <Link
              href={actor.href}
              prefetch={false}
              tabIndex={-1}
              className="mt-2 text-center min-w-0 flex flex-col gap-0.5 w-full px-0.5 cursor-pointer outline-none"
            >
              <h4
                className="text-xs sm:text-[13px] font-semibold text-zinc-100 group-hover/card:text-white transition-colors leading-snug truncate"
                title={actor.name}
              >
                {actor.name}
              </h4>
              {actor.character ? (
                <p
                  className="text-[11px] text-zinc-400 leading-snug truncate"
                  title={actor.character}
                >
                  {actor.character}
                </p>
              ) : (
                <p className="text-[11px] text-zinc-400 leading-snug truncate">
                  Diễn viên
                </p>
              )}
            </Link>
          </div>
        ))}
      </CarouselContainer>
    </div>
  );
};

export default MovieCastGallery;
