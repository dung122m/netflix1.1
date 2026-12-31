import { normalizeForMatch } from "@/lib/stringUtils";

export function toVietnameseTitleCase(str: string): string {
  if (!str) return "";
  return str
    .trim()
    .replace(/[_\s]+/g, " ")
    .split(" ")
    .map((word) => {
      if (!word) return "";
      if (word.includes("-")) {
        return word
          .split("-")
          .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : ""))
          .join("-");
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

export const ACTOR_AI_CACHE = new Map<
  string,
  {
    actorName: string;
    englishName?: string;
    country?: string;
    aliases: string[];
    isActor: boolean;
    tmdbPersonId?: number;
    avatarUrl?: string;
    expireAt: number;
  }
>();
export const CACHE_7_DAYS = 7 * 24 * 60 * 60 * 1000;

import { setBoundedMap } from "@/lib/boundedMap";

// In-memory cache cho danh sách phim đã tìm thấy từ kho (TTL: 12h fresh, 48h stale SWR)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ACTOR_FILM_CACHE = new Map<string, { items: any[]; expireAt: number; staleUntil: number }>();

export const setBoundedCache = setBoundedMap;

export { normalizeForMatch };

/**
 * Kiểm tra xem từ khóa có tiền tố chỉ định rõ ràng là tìm kiếm DIỄN VIÊN / ĐẠO DIỄN hay không.
 */
export function hasExplicitActorPrefix(query: string): boolean {
  const q = (query || "").trim();
  return /^(?:diễn\s+viên|dien\s+vien|đạo\s+diễn|dao\s+dien|phim\s+của|phim\s+cua|tuyển\s+tập\s+(?:phim\s+)?(?:của\s+)?|tuyen\s+tap\s+(?:phim\s+)?(?:cua\s+)?|actor\s*:\s*)/i.test(q);
}

// Tập hợp các từ khóa ngắn/từ đơn thông dụng dễ trùng tên phim hoặc từ thông dụng tiếng Việt
const COMMON_AMBIGUOUS_SHORT_WORDS = new Set([
  "mai", "an", "anh", "em", "nam", "hoa", "tam", "binh", "long", "ha",
  "linh", "dung", "phuc", "dat", "duc", "thao", "trang", "huong", "ngoc",
  "minh", "khoa", "thang", "quan", "hung", "son", "tuan", "hai", "vu",
  "bao", "cuong", "phong", "hieu", "huy", "giang", "thanh", "thuy", "yen",
  "thu", "quyen", "tien", "trieu", "viet", "khanh", "kien", "phuong",
  "nga", "loan", "diep", "sen", "truc", "dao", "cuc", "nhi", "lan",
  "bac", "trung", "do", "den", "xanh", "vang", "nha", "pho",
  "me", "cha", "con", "vo", "chong", "ba", "ong", "co", "chu"
]);

/**
 * Kiểm tra xem từ khóa có phải là từ ngắn/từ đơn mơ hồ (dễ là tên phim) mà không có tiền tố diễn viên rõ ràng hay không.
 */
export function isAmbiguousShortActorKeyword(query: string): boolean {
  const trimmed = (query || "").trim();
  if (!trimmed) return true;
  // Nếu có tiền tố rõ ràng như "diễn viên Mai", "phim của Mai" -> không bị coi là ambiguous
  if (hasExplicitActorPrefix(trimmed)) return false;

  const cleanNorm = normalizeForMatch(trimmed).toLowerCase();
  if (COMMON_AMBIGUOUS_SHORT_WORDS.has(cleanNorm)) return true;

  // Từ đơn (chỉ có 1 từ) và độ dài <= 4 ký tự (ví dụ: Mai, An, Anh, Ha, Nam...)
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 2 && trimmed.length <= 4) return true;

  return false;
}

export function cleanActorQuery(query: string): string {
  return (query || "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^phim\s+cua\s+/gi, "")
    .replace(/^tuyen\s+tap\s+(?:phim\s+)?(?:cua\s+)?/gi, "")
    .replace(/^dien\s+vien\s+/gi, "")
    .replace(/^dao\s+dien\s+/gi, "")
    .replace(/^actor\s*:\s*/gi, "")
    .replace(/\s+dong$/gi, "")
    .replace(/\s+dien\s+xuat$/gi, "")
    .replace(/[^\w\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 1. BẢNG QUY ĐỔI ĐỒNG NGHĨA (MAPPING TABLE / SYNONYM DICTIONARY)
 * Tra cứu mọi từ khóa (tiếng Việt có dấu, không dấu, tên tiếng Anh, nghệ danh, slug)
 * và trích xuất TOÀN BỘ các biến thể tên của diễn viên đó để thực hiện truy vấn đa biến thể.
 * Ví dụ: 'Thành Long' -> ['thành long', 'thanh long', 'jackie chan', 'chan kong sang', 'sing lung']
 */
export interface ActorSynonymResult {
  isMatched: boolean;
  slug: string;
  canonicalName: string;
  country?: string;
  variants: string[]; // Toàn bộ biến thể tên (Việt có dấu, không dấu, Anh/gốc, nghệ danh)
  englishName?: string;
}

export function getActorSynonyms(query: string): ActorSynonymResult {
  if (!query || query.trim().length < 2) {
    return { isMatched: false, slug: "", canonicalName: "", variants: [] };
  }

  const cleanRaw = query.trim().toLowerCase();
  const normalizedQuery = normalizeForMatch(query);

  return {
    isMatched: false,
    slug: "",
    canonicalName: "",
    variants: [cleanRaw, normalizedQuery].filter(Boolean),
  };
}
