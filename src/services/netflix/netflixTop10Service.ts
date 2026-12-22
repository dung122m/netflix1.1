import { cacheService } from "@/lib/cache";

export type NetflixRegion = "vn" | "global";

export interface NetflixTop10CategoryItem {
  id?: string;
  name: string;
  slug?: string;
}

export interface NetflixTop10Item {
  _id?: string;
  name: string;
  slug: string;
  origin_name?: string;
  poster_url?: string;
  thumb_url?: string;
  year?: number | string;
  quality?: string;
  type?: string;
  category?: NetflixTop10CategoryItem[] | string[] | string;
  country?: NetflixTop10CategoryItem[] | string[] | string;
  netflixRank?: number;
  netflixCategory?: "Films" | "TV";
  cumulativeWeeks?: number;
}

export interface NetflixTop10Snapshot {
  region: NetflixRegion;
  week: string;
  updatedAt: string;
  items: NetflixTop10Item[];
}

export const NETFLIX_TOP10_REDIS_KEYS: Record<NetflixRegion, string> = {
  vn: "netflix:top10:vn:v1",
  global: "netflix:top10:global:v1",
};

// 14 ngày: giữ dữ liệu tuần trước an toàn nếu Netflix ra file trễ hoặc job lỗi tạm thời
export const NETFLIX_TOP10_TTL_SECONDS = 14 * 24 * 3600;

/**
 * Đọc snapshot Top 10 Netflix đã được tính toán sẵn từ L1 RAM / L2 Upstash Redis.
 * Không gọi bất kỳ API bên ngoài nào (Netflix / TMDb / PhimAPI / NguonC) khi người dùng truy cập.
 */
export async function getNetflixTop10(
  region: NetflixRegion = "vn"
): Promise<NetflixTop10Snapshot | null> {
  const redisKey = NETFLIX_TOP10_REDIS_KEYS[region];
  try {
    const cached = await cacheService.get<NetflixTop10Snapshot>(redisKey);
    if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
      return cached;
    }
    return null;
  } catch {
    return null;
  }
}
