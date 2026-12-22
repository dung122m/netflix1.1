"use client";

import React, { useState, useRef, useMemo } from "react";
import { Film } from "lucide-react";
import { formatGenreName, formatCountryName } from "@/lib/movieMedia";
import {
  RankedCarouselSection,
  type RankedMovieData,
} from "@/components/movies/RankedCarouselSection";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import type {
  NetflixRegion,
  NetflixTop10Item,
  NetflixTop10Snapshot,
} from "@/services/netflix/netflixTop10Service";

const NETFLIX_TOP10_CACHE_KEY = "nanaflix_netflix_top10_v1";
const LOCAL_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 giờ

const TAB_CONFIG: Record<NetflixRegion, { title: string; subtitle: string }> = {
  vn: {
    title: "Top Netflix tuần này",
    subtitle: "Các phim thuộc Top Netflix Việt Nam có sẵn trên Nanaflix",
  },
  global: {
    title: "Top Netflix tuần này",
    subtitle: "Các phim thuộc Top Netflix Toàn cầu có sẵn trên Nanaflix",
  },
};

function readCachedRegion(region: NetflixRegion): NetflixTop10Item[] | null {
  try {
    const raw = localStorage.getItem(NETFLIX_TOP10_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      timestamp?: number;
      vn?: NetflixTop10Item[];
      global?: NetflixTop10Item[];
    };
    if (!parsed.timestamp || Date.now() - parsed.timestamp > LOCAL_CACHE_TTL_MS) {
      return null;
    }
    const items = parsed[region];
    return Array.isArray(items) && items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

function writeCachedRegion(region: NetflixRegion, items: NetflixTop10Item[]): void {
  try {
    const raw = localStorage.getItem(NETFLIX_TOP10_CACHE_KEY);
    const current = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    localStorage.setItem(
      NETFLIX_TOP10_CACHE_KEY,
      JSON.stringify({
        ...current,
        [region]: items,
        timestamp: Date.now(),
      })
    );
  } catch {
    // Bỏ qua nếu localStorage bị vô hiệu hóa
  }
}

function NetflixTopTrendingInner({
  initialSnapshot,
}: {
  initialSnapshot?: NetflixTop10Snapshot | null;
}) {
  const initialItems = initialSnapshot?.items ?? [];
  const hasInitialItems = initialItems.length > 0;

  const [activeRegion, setActiveRegion] = useState<NetflixRegion>("vn");
  const [items, setItems] = useState<NetflixTop10Item[]>(initialItems);
  const [loading, setLoading] = useState<boolean>(false);
  const [isFading, setIsFading] = useState<boolean>(false);

  const tabCacheRef = useRef<Partial<Record<NetflixRegion, NetflixTop10Item[]>>>(
    hasInitialItems ? { vn: initialItems } : {}
  );
  const activeRegionRef = useRef<NetflixRegion>("vn");

  const switchRegion = (nextRegion: NetflixRegion) => {
    if (nextRegion === activeRegion) return;

    setIsFading(true);
    setActiveRegion(nextRegion);
    activeRegionRef.current = nextRegion;

    const memCached = tabCacheRef.current[nextRegion];
    if (memCached && memCached.length > 0) {
      setItems(memCached);
      setTimeout(() => setIsFading(false), 100);
      return;
    }

    const storageCached = readCachedRegion(nextRegion);
    if (storageCached) {
      tabCacheRef.current[nextRegion] = storageCached;
      setItems(storageCached);
      setTimeout(() => setIsFading(false), 100);
      return;
    }

    setLoading(true);
    fetch(`/api/trending-netflix?region=${nextRegion}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: NetflixTop10Item[] } | null) => {
        if (Array.isArray(data?.items)) {
          tabCacheRef.current[nextRegion] = data.items;
          if (activeRegionRef.current === nextRegion) {
            setItems(data.items);
          }
          if (data.items.length > 0) {
            writeCachedRegion(nextRegion, data.items);
          }
        }
      })
      .catch(() => {
        // Giữ trạng thái hiện tại nếu lỗi mạng tạm thời
      })
      .finally(() => {
        setIsFading(false);
        setLoading(false);
      });
  };

  const rankedItems: RankedMovieData[] = useMemo(() => {
    return items.map((movie, index) => {
      const rawCountry = Array.isArray(movie.country)
        ? (typeof movie.country[0] === "object"
            ? movie.country[0]?.name || movie.country[0]?.slug
            : movie.country[0]) || ""
        : typeof movie.country === "string"
        ? movie.country
        : "";
      const countryText = formatCountryName(rawCountry);

      const rawCategory = Array.isArray(movie.category)
        ? (typeof movie.category[0] === "object"
            ? movie.category[0]?.name
            : movie.category[0]) || ""
        : typeof movie.category === "string"
        ? movie.category
        : "";
      const categoryText = formatGenreName(rawCategory);

      return {
        slug: movie.slug || `netflix-${activeRegion}-${index}`,
        title: movie.name || movie.origin_name || "Phim",
        origin_name: movie.origin_name,
        poster_url: movie.poster_url,
        thumb_url: movie.thumb_url,
        year: movie.year,
        quality: movie.quality,
        secondaryTag: categoryText || countryText,
      };
    });
  }, [items, activeRegion]);

  // Nếu chưa có snapshot nào (ví dụ trước khi job GitHub Actions chạy lần đầu), ẩn gọn section
  if (!hasInitialItems && !loading && items.length === 0) {
    return null;
  }

  const currentConfig = TAB_CONFIG[activeRegion];

  return (
    <RankedCarouselSection
      title={currentConfig.title}
      subtitle={currentConfig.subtitle}
      theme="red"
      ariaLabel="Bảng xếp hạng Top Netflix tuần này"
      resetTrigger={activeRegion}
      items={rankedItems}
      loading={loading}
      isFading={isFading}
      emptyIcon={<Film className="w-8 h-8 text-zinc-600 mb-2" />}
      emptyMessage="Chưa có phim Netflix phù hợp trong tuần này."
      actions={
        <SegmentedTabs<NetflixRegion>
          variant="pills"
          size="sm"
          ariaLabel="Khu vực bảng xếp hạng Netflix"
          activeTab={activeRegion}
          onChange={switchRegion}
          tabs={[
            { id: "vn", label: "Việt Nam" },
            { id: "global", label: "Toàn cầu" },
          ]}
        />
      }
    />
  );
}

export const NetflixTopTrending = React.memo(NetflixTopTrendingInner);
export default NetflixTopTrending;
