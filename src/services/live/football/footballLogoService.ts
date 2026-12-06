import { getTeamAsset, resolveEsportsTeam, normalizeTeamKey } from "@/data/live/teamAssets";
import { getR2TeamLogoUrl } from "@/lib/r2";
import { cleanSportsText, extractCoreTokens } from "./teamNormalizer";
import { cacheService } from "@/lib/cache";

export { normalizeTeamKey };

// ============================================================================
// 1. UNIFIED IN-MEMORY CACHE & DATA TYPES
// ============================================================================

export interface CachedLogoEntry {
  url: string;
  expiresAt: number;
}

export const POSITIVE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 ngày
export const NEGATIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;      // 6 giờ

// Bộ nhớ đệm L1 RAM duy nhất cho toàn bộ logo thể thao (bóng đá, bóng rổ, esports, tennis)
export const DYNAMIC_LOGO_CACHE = new Map<string, CachedLogoEntry>();

// Map tương thích ngược cho unit test và tra cứu 0ms
export const LOGO_CACHE = new Map<string, string>();
export const STATIC_CLUB_LOGOS: Record<string, string> = {};

export function getCachedLogo(key: string): string | null {
  const entry = DYNAMIC_LOGO_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    DYNAMIC_LOGO_CACHE.delete(key);
    return null;
  }
  return entry.url;
}

export function setCachedLogo(key: string, url: string, isNegative = false): void {
  const ttl = isNegative || !url ? NEGATIVE_CACHE_TTL_MS : POSITIVE_CACHE_TTL_MS;
  const entry: CachedLogoEntry = {
    url: url || "",
    expiresAt: Date.now() + ttl,
  };
  DYNAMIC_LOGO_CACHE.set(key, entry);
  if (url) {
    LOGO_CACHE.set(key, url);
  }
}

/**
 * Chuẩn hóa chuỗi tra cứu (bỏ dấu tiếng Việt, ký tự đặc biệt, chuyển chữ thường)
 */
export function normalizeEntityKey(name?: string | null): string {
  if (!name) return "";
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

/**
 * Tự động chuyển đổi logo ESPN sang phiên bản Dark Mode (nền trắng / tương phản cao)
 */
export function toDarkModeLogoUrl(url?: string | null): string {
  if (!url) return "";
  if (url.includes("/teamlogos/soccer/500/")) {
    const darkIds = ["367", "111", "361", "433", "370", "398", "358", "338", "373"];
    for (const id of darkIds) {
      if (url.includes(`/500/${id}.png`)) {
        return url.replace(`/500/${id}.png`, `/500-dark/${id}.png`);
      }
    }
  }
  if (url.includes("/teamlogos/nba/500/sa.png")) {
    return url.replace("/500/sa.png", "/500-dark/sa.png");
  }
  return url;
}

// ============================================================================
// 2. SO KHỚP DANH TÍNH ĐỘI BÓNG ĐÁ (THESPORTSDB IDENTITY MATCHING)
// ============================================================================

const DISCRIMINATIVE_WORDS = new Set([
  "city", "united", "utd", "wednesday", "rovers", "wanderers", "albion",
  "town", "athletic", "county", "forest", "hotspur", "villa", "palace",
  "inter", "milan", "real", "atletico", "sporting", "borussia",
  "north", "south", "east", "west", "central"
]);

function extractTokens(name: string): string[] {
  return cleanSportsText(name).split(/\s+/).filter(Boolean);
}

export function isTeamIdentityMatch(
  queriedTeam: string,
  apiTeam: { strTeam?: string; strTeamShort?: string; strAlternate?: string },
): boolean {
  if (!queriedTeam || !apiTeam || !apiTeam.strTeam) return false;

  const qKey = normalizeTeamKey(queriedTeam);
  const teamKey = normalizeTeamKey(apiTeam.strTeam);
  const altKey = apiTeam.strAlternate ? normalizeTeamKey(apiTeam.strAlternate) : "";
  const shortKey = apiTeam.strTeamShort ? normalizeTeamKey(apiTeam.strTeamShort) : "";

  if (qKey && (qKey === teamKey || (altKey && qKey === altKey) || (shortKey && qKey === shortKey))) {
    return true;
  }

  const RESERVE_OR_YOUTH_RE = /\b(?:jong|reserves?|ii|iii|iv|u1[5-9]|u2[0-3])\b/i;
  if (RESERVE_OR_YOUTH_RE.test(apiTeam.strTeam) && !RESERVE_OR_YOUTH_RE.test(queriedTeam)) {
    return false;
  }

  const qTokens = extractTokens(queriedTeam);
  const apiTokens = extractTokens(apiTeam.strTeam);

  const qNumbers = qTokens.filter((t) => /^\d+$/.test(t));
  const apiNumbers = apiTokens.filter((t) => /^\d+$/.test(t));
  const isFoundingYearOnlyOnOneSide =
    (qNumbers.length > 0 &&
      apiNumbers.length === 0 &&
      qNumbers.every((n) => /^(?:18|19|20)\d{2}$/.test(n))) ||
    (apiNumbers.length > 0 &&
      qNumbers.length === 0 &&
      apiNumbers.every((n) => /^(?:18|19|20)\d{2}$/.test(n)));
  if (
    !isFoundingYearOnlyOnOneSide &&
    (qNumbers.length !== apiNumbers.length || !qNumbers.every((n) => apiNumbers.includes(n)))
  ) {
    return false;
  }

  const STRICT_DISCRIMINATIVE = new Set([
    "city", "united", "utd", "wednesday", "rovers", "wanderers", "albion", "town"
  ]);
  const qStrict = qTokens.filter((t) => STRICT_DISCRIMINATIVE.has(t));
  const apiStrict = apiTokens.filter((t) => STRICT_DISCRIMINATIVE.has(t));
  if (qStrict.length !== apiStrict.length || !qStrict.every((w) => apiStrict.includes(w))) {
    return false;
  }

  const qDisc = qTokens.filter((t) => DISCRIMINATIVE_WORDS.has(t));
  const apiDisc = apiTokens.filter((t) => DISCRIMINATIVE_WORDS.has(t));
  if (qDisc.length > 0 && apiDisc.length > 0 && !qDisc.some((d) => apiDisc.includes(d))) {
    return false;
  }

  const qCore = extractCoreTokens(queriedTeam);
  const apiCore = extractCoreTokens(apiTeam.strTeam);
  if (qCore.length === 0 || apiCore.length === 0) return false;

  const shared = qCore.filter((t) => apiCore.includes(t));
  if (qCore.length > 1 || apiCore.length > 1) {
    if (shared.length < Math.min(qCore.length, apiCore.length)) {
      return false;
    }
  }

  return shared.length > 0;
}

// ============================================================================
// 3. BASKETBALL RESOLVER (ESPN API & CDN)
// ============================================================================

interface EspnTeamRecord {
  id: string;
  name: string;
  displayName: string;
  shortDisplayName: string;
  abbreviation: string;
  nickname?: string;
  logo: string;
  searchTokens: Set<string>;
}

let espnBasketballIndex: EspnTeamRecord[] | null = null;
let espnIndexLoadingPromise: Promise<EspnTeamRecord[]> | null = null;

async function loadEspnBasketballIndex(): Promise<EspnTeamRecord[]> {
  if (espnBasketballIndex) return espnBasketballIndex;
  if (espnIndexLoadingPromise) return espnIndexLoadingPromise;

  espnIndexLoadingPromise = (async () => {
    const nbaRecords: EspnTeamRecord[] = [];
    const ncaaRecords: EspnTeamRecord[] = [];

    async function fetchEspnTeams(url: string, targetArr: EspnTeamRecord[], isNba = false) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
        if (!res.ok) return;
        const data = await res.json();
        const teams = data.sports?.[0]?.leagues?.[0]?.teams || [];
        for (const item of teams) {
          const t = item.team;
          if (!t?.displayName || !t?.logos?.[0]?.href) continue;
          let logoUrl = t.logos[0].href;
          if (isNba && logoUrl.includes("/teamlogos/nba/500/sa.png")) {
            logoUrl = logoUrl.replace("/500/sa.png", "/500-dark/sa.png");
          }
          const tokens = new Set<string>();
          for (const field of [t.name, t.displayName, t.shortDisplayName, t.abbreviation, t.nickname]) {
            if (field) {
              const norm = normalizeEntityKey(field);
              if (norm) tokens.add(norm);
            }
          }
          targetArr.push({
            id: t.id,
            name: t.name || "",
            displayName: t.displayName || "",
            shortDisplayName: t.shortDisplayName || "",
            abbreviation: t.abbreviation || "",
            nickname: t.nickname,
            logo: logoUrl,
            searchTokens: tokens,
          });
        }
      } catch {
        // Bỏ qua lỗi mạng
      }
    }

    await Promise.allSettled([
      fetchEspnTeams("https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/teams?limit=100", nbaRecords, true),
      fetchEspnTeams("https://site.web.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams?limit=350", ncaaRecords, false),
    ]);

    espnBasketballIndex = [...nbaRecords, ...ncaaRecords];
    return espnBasketballIndex;
  })();

  return espnIndexLoadingPromise;
}

export async function resolveBasketballTeamLogo(teamName: string): Promise<string> {
  const normKey = normalizeEntityKey(teamName);
  if (!normKey) return "";

  const cached = getCachedLogo(`basketball:${normKey}`);
  if (cached !== null) return cached;

  const index = await loadEspnBasketballIndex();

  for (const t of index) {
    if (t.searchTokens.has(normKey)) {
      setCachedLogo(`basketball:${normKey}`, t.logo);
      return t.logo;
    }
  }

  if (normKey.length >= 4) {
    for (const t of index) {
      const displayKey = normalizeEntityKey(t.displayName);
      const nameKey = normalizeEntityKey(t.name);
      if (
        (displayKey.length >= 4 && (displayKey === normKey || displayKey.startsWith(normKey) || normKey.startsWith(displayKey))) ||
        (nameKey.length >= 4 && (nameKey === normKey || nameKey.startsWith(normKey) || normKey.startsWith(nameKey)))
      ) {
        setCachedLogo(`basketball:${normKey}`, t.logo);
        return t.logo;
      }
    }
  }

  const wikiLogo = await searchWikimediaStrict(teamName, "basketball");
  setCachedLogo(`basketball:${normKey}`, wikiLogo, !wikiLogo);
  return wikiLogo;
}

// ============================================================================
// 4. WIKIMEDIA VERIFIED RESOLVER (ESPORTS, TENNIS, GENERAL)
// ============================================================================

const DISALLOWED_WIKI_KEYWORDS = [
  "(gamer)", "(player)", "interview", "roster", "season",
  "tournament", "championships –", "stadium", "arena", "streamer",
];

const ALLOWED_IMAGE_INDICATORS = [
  "logo", "crest", "badge", "emblem", "shield", "wordmark", "insignia", ".svg",
];

const DISALLOWED_IMAGE_KEYWORDS = [
  "ambox", "pictogram", "emojione", "cruz_roja", "commons-logo",
  "wikinews", "question_book", "edit-clear", "symbol_",
];

function isLikelyLogoImage(url?: string, filename?: string): boolean {
  if (!url) return false;
  const combined = `${url} ${filename || ""}`.toLowerCase();
  if (DISALLOWED_IMAGE_KEYWORDS.some((kw) => combined.includes(kw))) {
    return false;
  }
  return ALLOWED_IMAGE_INDICATORS.some((ind) => combined.includes(ind));
}

function isDisallowedPage(title = "", desc = "", category?: string): boolean {
  const combined = `${title} ${desc}`.toLowerCase();
  for (const kw of DISALLOWED_WIKI_KEYWORDS) {
    if (category === "tennis" && (kw === "tournament" || kw === "championships –")) continue;
    if (combined.includes(kw)) return true;
  }
  return false;
}

function verifyStrictIdentityMatch(target: string, resultTitle: string): boolean {
  const normTarget = normalizeEntityKey(target);
  const normResult = normalizeEntityKey(resultTitle);
  if (!normTarget || !normResult) return false;

  if (normTarget === normResult) return true;

  if (normResult.startsWith(normTarget) || normTarget.startsWith(normResult)) {
    const diff = Math.abs(normTarget.length - normResult.length);
    if (diff <= 8) return true;
  }

  return false;
}

async function fetchImageInfoThumbnail(fileName: string): Promise<string> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(fileName)}&prop=imageinfo&iiprop=url&iiurlwidth=400&format=json`;
    const res = await fetch(url, {
      headers: { "User-Agent": "NanaflixSportsBot/1.0 (sports-logo@nanaflix.app)" },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return "";
    const data = await res.json();
    const pages = data.query?.pages ? Object.values(data.query.pages) : [];
    interface WikiPageImageInfo {
      imageinfo?: Array<{ thumburl?: string; url?: string }>;
    }
    const info = (pages[0] as WikiPageImageInfo | undefined)?.imageinfo?.[0];
    return info?.thumburl || info?.url || "";
  } catch {
    return "";
  }
}

async function searchWikimediaStrict(
  entityName: string,
  category: "esports" | "basketball" | "tennis" | "general"
): Promise<string> {
  const cleanName = entityName
    .replace(/^CLB\s+/i, "")
    .replace(/^Team\s+/i, "")
    .replace(/\s+(Esports|Gaming|Team|Club|FC|LCK|LPL|VCS)$/i, "")
    .trim();

  const directTitles = [
    cleanName.replace(/\s+/g, "_") + (category === "esports" ? "_(esports)" : ""),
    cleanName.replace(/\s+/g, "_"),
    entityName.replace(/\s+/g, "_"),
  ];

  if (category === "tennis") {
    if (/roland[- ]?garros/i.test(entityName)) {
      directTitles.unshift("French_Open", "Roland_Garros");
    } else if (/wimbledon/i.test(entityName)) {
      directTitles.unshift("Wimbledon_Championships", "The_Championships,_Wimbledon");
    } else if (/us[- ]?open/i.test(entityName)) {
      directTitles.unshift("US_Open_(tennis)");
    } else if (/australian[- ]?open/i.test(entityName)) {
      directTitles.unshift("Australian_Open");
    } else if (/atp/i.test(entityName)) {
      directTitles.unshift("ATP_Tour");
    } else if (/wta/i.test(entityName)) {
      directTitles.unshift("WTA_Tour");
    }
  }

  for (const title of directTitles) {
    try {
      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
      const res = await fetch(summaryUrl, {
        headers: { "User-Agent": "NanaflixSportsBot/1.0 (sports-logo@nanaflix.app)" },
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const d = await res.json();
        const imgUrl = d.thumbnail?.source || d.originalimage?.source;
        const isTennisAthlete =
          category === "tennis" &&
          /tennis/i.test(d.description || "") &&
          !/tournament|championship|open\b/i.test(d.description || "") &&
          !DISALLOWED_IMAGE_KEYWORDS.some((kw) => (imgUrl || "").toLowerCase().includes(kw));
        if (
          imgUrl &&
          (isLikelyLogoImage(imgUrl, d.title) || isTennisAthlete) &&
          !isDisallowedPage(d.title, d.description, category)
        ) {
          if (verifyStrictIdentityMatch(cleanName, d.title) || (category === "tennis" && !isTennisAthlete)) {
            return imgUrl;
          }
        }
      }
    } catch {
      // Tiếp tục
    }
  }

  for (const title of directTitles.slice(0, 2)) {
    try {
      const imgListUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=images&format=json`;
      const res = await fetch(imgListUrl, {
        headers: { "User-Agent": "NanaflixSportsBot/1.0 (sports-logo@nanaflix.app)" },
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const data = await res.json();
        const pages = data.query?.pages ? Object.values(data.query.pages) : [];
        interface WikiPageImages {
          images?: Array<{ title: string }>;
        }
        const images: Array<{ title: string }> = (pages[0] as WikiPageImages | undefined)?.images || [];
        for (const img of images) {
          const fileTitle = img.title || "";
          const lowerFile = fileTitle.toLowerCase();
          if (
            isLikelyLogoImage(fileTitle, fileTitle) &&
            (lowerFile.includes("logo") || lowerFile.includes("crest") || lowerFile.includes("emblem")) &&
            !DISALLOWED_IMAGE_KEYWORDS.some((kw) => lowerFile.includes(kw))
          ) {
            const thumb = await fetchImageInfoThumbnail(fileTitle);
            if (thumb) return thumb;
          }
        }
      }
    } catch {
      // Bỏ qua
    }
  }

  const searchQuery = `${cleanName}${category === "esports" ? " esports team" : category === "tennis" ? " tennis tournament" : ""}`;
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(
    searchQuery
  )}&gsrlimit=5&prop=pageimages|description&pithumbsize=400`;

  try {
    const res = await fetch(searchUrl, {
      headers: { "User-Agent": "NanaflixSportsBot/1.0 (sports-logo@nanaflix.app)" },
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = await res.json();
      const pages = data.query?.pages ? Object.values(data.query.pages) : [];
      interface WikiSearchResultPage {
        title?: string;
        description?: string;
        pageimage?: string;
        thumbnail?: { source?: string };
        index?: number;
      }
      pages.sort((a, b) => {
        const pageA = a as WikiSearchResultPage;
        const pageB = b as WikiSearchResultPage;
        return (pageA.index || 99) - (pageB.index || 99);
      });

      for (const p of pages as WikiSearchResultPage[]) {
        if (!p.title || isDisallowedPage(p.title, p.description, category)) continue;
        const img = p.thumbnail?.source;
        const isTennisAthlete =
          category === "tennis" &&
          /tennis/i.test(p.description || "") &&
          !/tournament|championship|open\b/i.test(p.description || "") &&
          !DISALLOWED_IMAGE_KEYWORDS.some((kw) => (img || "").toLowerCase().includes(kw));
        if (img && (isLikelyLogoImage(img, p.pageimage || p.title) || isTennisAthlete)) {
          if (verifyStrictIdentityMatch(cleanName, p.title)) {
            return img;
          }
        }
      }
    }
  } catch {
    // Timeout
  }

  return "";
}

export async function resolveEsportsTeamLogo(teamName: string): Promise<string> {
  const normKey = normalizeEntityKey(teamName);
  if (!normKey) return "";

  const cached = getCachedLogo(`esports:${normKey}`);
  if (cached !== null) return cached;

  const logo = await searchWikimediaStrict(teamName, "esports");
  setCachedLogo(`esports:${normKey}`, logo, !logo);
  return logo;
}

export async function resolveTennisEntityLogo(entityName: string): Promise<string> {
  const normKey = normalizeEntityKey(entityName);
  if (!normKey) return "";

  const cached = getCachedLogo(`tennis:${normKey}`);
  if (cached !== null) return cached;

  const logo = await searchWikimediaStrict(entityName, "tennis");
  setCachedLogo(`tennis:${normKey}`, logo, !logo);
  return logo;
}

const IN_FLIGHT_FETCHES = new Map<string, Promise<string>>();
const REDIS_LOGO_PREFIX = "live:logo:v2:";

async function resolveWithCacheAndRedis(
  cacheKey: string,
  fetcher: () => Promise<string>,
  negativeTtlSec = 3600,
): Promise<string> {
  const cached = getCachedLogo(cacheKey);
  if (cached !== null) return cached;

  const redisKey = `${REDIS_LOGO_PREFIX}${cacheKey}`;
  if (process.env.NODE_ENV !== "test") {
    try {
      const redisHit = await cacheService.get<string>(redisKey);
      if (typeof redisHit === "string") {
        setCachedLogo(cacheKey, redisHit, !redisHit);
        return redisHit;
      }
    } catch {
      // Graceful fallback
    }
  }

  const inFlight = IN_FLIGHT_FETCHES.get(cacheKey);
  if (inFlight) return inFlight;

  const fetchPromise = (async () => {
    try {
      const result = await fetcher();
      setCachedLogo(cacheKey, result, !result);
      if (process.env.NODE_ENV !== "test") {
        const ttl = result ? 7 * 86400 : negativeTtlSec;
        cacheService.set(redisKey, result, ttl).catch(() => {});
      }
      return result;
    } catch {
      setCachedLogo(cacheKey, "", true);
      if (process.env.NODE_ENV !== "test") {
        cacheService.set(redisKey, "", negativeTtlSec).catch(() => {});
      }
      return "";
    } finally {
      IN_FLIGHT_FETCHES.delete(cacheKey);
    }
  })();

  IN_FLIGHT_FETCHES.set(cacheKey, fetchPromise);
  return fetchPromise;
}

export async function resolveDynamicSportsLogo(name: string, sport?: string): Promise<string> {
  if (!name || !name.trim()) return "";
  const key = `${sport || "all"}:${normalizeEntityKey(name)}`;

  return resolveWithCacheAndRedis(key, async () => {
    const s = (sport || "").toLowerCase();
    if (s === "basketball") return resolveBasketballTeamLogo(name);
    if (s === "esports") return resolveEsportsTeamLogo(name);
    if (s === "tennis") return resolveTennisEntityLogo(name);
    return searchWikimediaStrict(name, "general");
  });
}

// ============================================================================
// 5. UNIFIED DISPATCHER: resolveTeamLogo & enrichMatchLogosSync
// ============================================================================

/**
 * Cổng phân giải Logo duy nhất (Unified Resolver) cho toàn bộ nền tảng thể thao Nanaflix.
 * Tầng 1: Esports curated check (0ms)
 * Tầng 2: RAM caches L1 (0ms)
 * Tầng 3: Curated team assets & R2 CDN (0ms)
 * Tầng 4: Dynamic APIs (ESPN, TheSportsDB, Wikimedia)
 */
function getScopedLogoCacheKey(key: string, sport?: string | null): string {
  const s = (sport || "").toLowerCase().trim();
  if (!s || s === "football" || s === "other" || s === "all") {
    return key;
  }
  return `${s}:${key}`;
}

export async function resolveTeamLogo(teamName: string, sport?: string): Promise<string> {
  if (!teamName) return "";

  const normalizedSport = (sport || "").toLowerCase().trim();
  const isEsportsOrGeneric = !normalizedSport || normalizedSport === "esports" || normalizedSport === "other";
  const isFootballOrGeneric = !normalizedSport || normalizedSport === "football" || normalizedSport === "other";

  // 1. Tra cứu logo Esports curated (0ms) - chỉ khi không thuộc môn thể thao khác
  if (isEsportsOrGeneric) {
    const esp = resolveEsportsTeam(teamName);
    if (esp?.logo) {
      const key = normalizeTeamKey(teamName);
      if (key) {
        const scopedKey = getScopedLogoCacheKey(key, normalizedSport);
        STATIC_CLUB_LOGOS[scopedKey] = esp.logo;
        setCachedLogo(`${normalizedSport || "all"}:${key}`, esp.logo);
      }
      return esp.logo;
    }
  }

  const key = normalizeTeamKey(teamName);
  if (!key) return "";
  const scopedKey = getScopedLogoCacheKey(key, normalizedSport);

  // 2. Tra cứu RAM cache L1 (0ms, cách ly theo bộ môn)
  if (STATIC_CLUB_LOGOS[scopedKey]) {
    setCachedLogo(`${normalizedSport || "all"}:${key}`, STATIC_CLUB_LOGOS[scopedKey]);
    return STATIC_CLUB_LOGOS[scopedKey];
  }

  // 3. Tra cứu curated TeamAsset từ teamAssets.ts (0ms O(1))
  const asset = getTeamAsset(teamName, sport);
  if (asset?.logo) {
    STATIC_CLUB_LOGOS[scopedKey] = asset.logo;
    setCachedLogo(`${normalizedSport || "all"}:${key}`, asset.logo);
    return asset.logo;
  }

  // 4. Tra cứu từ Cloudflare R2 Manifest (0ms O(1))
  const r2Logo = getR2TeamLogoUrl(teamName, sport);
  if (r2Logo) {
    STATIC_CLUB_LOGOS[scopedKey] = r2Logo;
    setCachedLogo(`${normalizedSport || "all"}:${key}`, r2Logo);
    return r2Logo;
  }

  // 5. Kiểm tra in-memory cache (cách ly theo bộ môn)
  if (LOGO_CACHE.has(scopedKey)) return LOGO_CACHE.get(scopedKey) || "";
  const dynamicCached = getCachedLogo(`${normalizedSport || "all"}:${key}`);
  if (dynamicCached !== null) return dynamicCached;

  // 6. Các môn khác (Basketball, Esports, Tennis, Volleyball...) -> Không tra cứu TheSportsDB bóng đá
  if (!isFootballOrGeneric) {
    const dynamicLogo = await resolveDynamicSportsLogo(teamName, sport);
    LOGO_CACHE.set(scopedKey, dynamicLogo);
    setCachedLogo(`${normalizedSport}:${key}`, dynamicLogo);
    return dynamicLogo;
  }

  // 7. Tìm kiếm bóng đá thống nhất qua L2 Redis -> ESPN Search -> TheSportsDB -> Wikimedia
  const cacheKey = `${normalizedSport || "football"}:${key}`;
  const resolvedFootball = await resolveWithCacheAndRedis(cacheKey, async () => {
    const espnLogo = await resolveEspnFootballTeamLogo(teamName);
    if (espnLogo) return espnLogo;

    const queries = buildFootballSearchQueries(teamName).slice(0, 3);
    for (const q of queries) {
      try {
        const res = await fetch(
          `https://www.thesportsdb.com/api/v1/json/3/searchteams.php?t=${encodeURIComponent(q)}`,
          {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
              Accept: "application/json",
            },
            signal: AbortSignal.timeout(1800),
          },
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.teams)) {
            for (const t of data.teams) {
              if (t?.strBadge && isTeamIdentityMatch(teamName, t)) {
                return t.strBadge;
              }
            }
          }
        }
      } catch {
        // Timeout -> tiếp tục
      }
    }

    return searchWikimediaStrict(teamName, "general");
  });

  LOGO_CACHE.set(scopedKey, resolvedFootball);
  LOGO_CACHE.set(key, resolvedFootball);
  setCachedLogo(`${sport || "all"}:${key}`, resolvedFootball, !resolvedFootball);
  return resolvedFootball;
}

const INVALID_LOGO_PLACEHOLDERS = new Set([
  "https://img.gavang.net/placeholder.png",
]);

function isMissingOrPlaceholderLogo(url?: string): boolean {
  if (!url || !url.trim()) return true;
  if (INVALID_LOGO_PLACEHOLDERS.has(url.trim())) return true;
  return url.includes("tinhlagi.pro/logo.jpg");
}

function buildFootballSearchQueries(teamName: string): string[] {
  const noBrackets = teamName
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const clean = noBrackets
    .replace(/^(?:CLB|FC|AFC|CF|SC|S\.S\.C\.|SSC|VfB|AC|AS|RC|CSD|CA|CD|UD|SD|FK|SK|Deportes|Municipal)\s+/i, "")
    .replace(/\s+(?:FC|CLB|FK|SC|CF|JK|S\.K\.?|SK|IF|BK|SV)$/i, "")
    .replace(/\s+(?:18|19|20)\d{2}$/, "")
    .trim();

  const coreTokens = extractCoreTokens(clean || noBrackets);
  const candidates = [
    clean,
    clean.replace(/-/g, " "),
    clean.replace(/^Saint\s+/i, "St "),
    clean.replace(/^St\s+/i, "Saint "),
    noBrackets,
  ];
  if (coreTokens.length >= 2 && coreTokens[0].length >= 5) {
    candidates.push(coreTokens[0]);
  }
  return Array.from(new Set(candidates.map((c) => c.trim()).filter(Boolean)));
}

interface EspnSearchItem {
  displayName?: string;
  name?: string;
  shortDisplayName?: string;
  abbreviation?: string;
  sport?: string;
  league?: string;
  logos?: Array<{ href?: string }>;
  logo?: string;
}

async function resolveEspnFootballTeamLogo(teamName: string): Promise<string> {
  const isWomenQuery = /\b(?:women|woman|female|femenino|feminin|nu)\b/i.test(teamName);
  const queries = buildFootballSearchQueries(teamName).slice(0, 3);

  for (const q of queries) {
    try {
      const url = `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(q)}&type=team&limit=8`;
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Nanaflix/1.0 (LogoResolver)",
        },
        signal: AbortSignal.timeout(2200),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const items: EspnSearchItem[] = Array.isArray(data?.items) ? data.items : [];
      const soccerItems = items.filter((item) => {
        if (item?.sport !== "soccer") return false;
        const logoUrl = item.logos?.[0]?.href || item.logo;
        return Boolean(logoUrl && item.displayName);
      });

      // Sắp xếp ưu tiên đội nam cấp cao / giải chính thức trước các đội nữ / dự bị
      soccerItems.sort((a, b) => {
        const leagueA = (a.league || "").toLowerCase();
        const leagueB = (b.league || "").toLowerCase();
        const isWomenA = /\.w\.|wchampions|copa_de_la_reina|women|fem/.test(leagueA);
        const isWomenB = /\.w\.|wchampions|copa_de_la_reina|women|fem/.test(leagueB);
        if (!isWomenQuery && isWomenA !== isWomenB) return isWomenA ? 1 : -1;
        const isFriendlyA = leagueA === "club.friendly";
        const isFriendlyB = leagueB === "club.friendly";
        if (isFriendlyA !== isFriendlyB) return isFriendlyA ? 1 : -1;
        return 0;
      });

      for (const item of soccerItems) {
        const leagueLower = (item.league || "").toLowerCase();
        if (!isWomenQuery && /\.w\.|wchampions|copa_de_la_reina|women|fem/.test(leagueLower)) {
          continue;
        }
        const logoUrl = item.logos?.[0]?.href || item.logo || "";
        if (
          logoUrl &&
          isTeamIdentityMatch(teamName, {
            strTeam: item.displayName || item.name,
            strTeamShort: item.shortDisplayName,
            strAlternate: item.abbreviation,
          })
        ) {
          return toDarkModeLogoUrl(logoUrl);
        }
      }
    } catch {
      // Timeout -> thử query tiếp theo
    }
  }
  return "";
}

/**
 * Phục hồi logo 0ms đồng bộ từ static dictionary & dynamic cache mà không block critical path.
 */
export function enrichMatchLogosSync<
  T extends { team1: string; team2: string; homeLogo?: string; awayLogo?: string; sport?: string }
>(matches: T[]): T[] {
  const resolveSync = (teamName: string, sport?: string): string | null => {
    const normalizedSport = (sport || "").toLowerCase().trim();
    const s = normalizedSport || "all";
    const isEsportsOrGeneric = !normalizedSport || normalizedSport === "esports" || normalizedSport === "other";

    if (isEsportsOrGeneric) {
      const esp = resolveEsportsTeam(teamName);
      if (esp?.logo) return esp.logo;
    }

    const asset = getTeamAsset(teamName, sport);
    if (asset?.logo) return asset.logo;

    const r2Logo = getR2TeamLogoUrl(teamName, sport);
    if (r2Logo) return r2Logo;

    const key = normalizeTeamKey(teamName);
    if (!key) return null;
    const scopedKey = getScopedLogoCacheKey(key, normalizedSport);

    if (STATIC_CLUB_LOGOS[scopedKey]) return STATIC_CLUB_LOGOS[scopedKey];
    const cached =
      getCachedLogo(`${s}:${key}`) ??
      (normalizedSport === "football" || !normalizedSport ? getCachedLogo(`football:${key}`) : null) ??
      LOGO_CACHE.get(scopedKey);
    return cached || null;
  };

  for (const m of matches) {
    if (m.team1 && isMissingOrPlaceholderLogo(m.homeLogo)) {
      const resolved = resolveSync(m.team1, m.sport);
      if (resolved) m.homeLogo = resolved;
    }
    if (m.team2 && isMissingOrPlaceholderLogo(m.awayLogo)) {
      const resolved = resolveSync(m.team2, m.sport);
      if (resolved) m.awayLogo = resolved;
    }
  }
  return matches;
}

export interface LogoEnrichmentOptions {
  budgetMs?: number;
  concurrency?: number;
}

export async function enrichMatchLogos<
  T extends { team1: string; team2: string; homeLogo?: string; awayLogo?: string; sport?: string }
>(matches: T[], options?: LogoEnrichmentOptions): Promise<T[]> {
  enrichMatchLogosSync(matches);
  if (!matches || matches.length === 0) return matches;

  const tasksMap = new Map<string, { teamName: string; sport?: string }>();
  const registerIfMissing = (teamName: string, logo: string | undefined, sport?: string) => {
    if (!teamName || !isMissingOrPlaceholderLogo(logo)) return;
    const asset = getTeamAsset(teamName, sport);
    if (asset?.isCountry && asset.emoji) return;
    const key = normalizeTeamKey(teamName);
    if (!key) return;
    const taskKey = `${(sport || "football").toLowerCase()}:${key}`;
    if (!tasksMap.has(taskKey)) {
      tasksMap.set(taskKey, { teamName, sport });
    }
  };

  for (const m of matches) {
    registerIfMissing(m.team1, m.homeLogo, m.sport);
    registerIfMissing(m.team2, m.awayLogo, m.sport);
  }

  if (tasksMap.size === 0) return matches;

  const resolvedMap = new Map<string, string>();
  const entries = Array.from(tasksMap.entries());
  const concurrency = Math.max(1, options?.concurrency ?? 8);
  let cursor = 0;

  const workerPromise = Promise.all(
    Array.from({ length: Math.min(concurrency, entries.length) }, async () => {
      while (cursor < entries.length) {
        const idx = cursor++;
        const [taskKey, info] = entries[idx];
        try {
          const url = await resolveTeamLogo(info.teamName, info.sport);
          if (url) resolvedMap.set(taskKey, url);
        } catch {
          // Tiếp tục đội kế tiếp
        }
      }
    }),
  );

  if (options?.budgetMs && options.budgetMs > 0) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      workerPromise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, options.budgetMs);
      }),
    ]);
    if (timer) clearTimeout(timer);
  } else {
    await workerPromise;
  }

  for (const m of matches) {
    if (m.team1 && isMissingOrPlaceholderLogo(m.homeLogo)) {
      const k = `${(m.sport || "football").toLowerCase()}:${normalizeTeamKey(m.team1)}`;
      const resolved = resolvedMap.get(k);
      if (resolved) m.homeLogo = resolved;
    }
    if (m.team2 && isMissingOrPlaceholderLogo(m.awayLogo)) {
      const k = `${(m.sport || "football").toLowerCase()}:${normalizeTeamKey(m.team2)}`;
      const resolved = resolvedMap.get(k);
      if (resolved) m.awayLogo = resolved;
    }
  }

  return enrichMatchLogosSync(matches);
}

export function triggerBackgroundLogoEnrichment<
  T extends { team1: string; team2: string; homeLogo?: string; awayLogo?: string; sport?: string }
>(matches: T[]): void {
  enrichMatchLogosSync(matches);
  if (process.env.NODE_ENV !== "test" && matches.length > 0) {
    enrichMatchLogos(matches, { budgetMs: 8000, concurrency: 6 }).catch(() => {});
  }
}
