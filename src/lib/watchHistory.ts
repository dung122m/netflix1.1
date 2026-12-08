import {
  getCurrentAuthUserSync,
  getSyncedAuthInstance,
  getOrLoadAuthInstance,
} from "./authSessionState";
import { getOrCreateAnonymousId } from "./analyticsClient";
import { markEpisodeAsWatched, getWatchedEpisodes, extractEpisodeNumber } from "./episodeTracker";
import { isFullEpisodeLabel } from "./formatEpisode";

export type WatchHistorySyncHandler = {
  saveItem: (uid: string, item: WatchHistoryItem, delayMs?: number, options?: { force?: boolean; isEnded?: boolean }) => void;
  saveItemsBatch: (uid: string, items: WatchHistoryItem[]) => void;
  removeItem: (uid: string, slug: string) => void;
  clearAll: (uid: string) => void;
};

let syncHandler: WatchHistorySyncHandler | null = null;

export function registerWatchHistorySyncHandler(handler: WatchHistorySyncHandler | null): void {
  syncHandler = handler;
}

export interface WatchHistoryItem {
  slug: string;
  title: string;
  origin_name?: string;
  tmdbId?: string | number;
  poster: string;
  thumb?: string;
  episodeName?: string;
  episodeSlug?: string;
  nextEpisodeSlug?: string;
  nextEpisodeName?: string;
  year?: number | string;
  quality?: string;
  category?: string;
  country?: string;
  type?: string;
  actor?: string[];
  updatedAt: number;
  progressSeconds?: number;
  durationSeconds?: number;
  watchedEpisodes?: string[];
}

const HISTORY_KEY = "nanaflix_watch_history";
const EPISODES_PROGRESS_KEY = "nanaflix_episodes_progress";
const GUEST_HISTORY_SLUGS_KEY = "nanaflix_guest_history_slugs";
const HISTORY_OWNER_META_KEY = "nanaflix_history_owner_v1";
const CACHED_AUTH_USER_KEY = "nanaflix_cached_auth_user";
export const MAX_HISTORY_STORAGE_ITEMS = 150;
export const MAX_HISTORY_ITEMS = MAX_HISTORY_STORAGE_ITEMS;

interface HistoryOwnerMeta {
  uid: string | null;
  pendingSlugs?: string[];
}

function getCachedAuthUidForHistory(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHED_AUTH_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: unknown };
    return typeof parsed?.uid === "string" && parsed.uid ? parsed.uid : null;
  } catch {
    return null;
  }
}

function readHistoryOwnerMeta(): HistoryOwnerMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(HISTORY_OWNER_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HistoryOwnerMeta;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeHistoryOwnerMeta(meta: HistoryOwnerMeta | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!meta) {
      localStorage.removeItem(HISTORY_OWNER_META_KEY);
      return;
    }
    localStorage.setItem(HISTORY_OWNER_META_KEY, JSON.stringify(meta));
  } catch {}
}

function markHistorySlugPendingForUser(uid: string | null, slug: string): void {
  if (!uid || !slug || typeof window === "undefined") return;
  const current = readHistoryOwnerMeta();
  const baseSlugs =
    current && current.uid === uid && Array.isArray(current.pendingSlugs)
      ? current.pendingSlugs
      : [];
  const nextSlugs = [slug, ...baseSlugs.filter((s) => s !== slug)].slice(
    0,
    MAX_HISTORY_STORAGE_ITEMS,
  );
  writeHistoryOwnerMeta({ uid, pendingSlugs: nextSlugs });
}

export function clearHistoryPendingSlugs(uid: string, slugs: string[]): void {
  if (!uid || !Array.isArray(slugs) || slugs.length === 0 || typeof window === "undefined") {
    return;
  }
  const current = readHistoryOwnerMeta();
  if (!current || current.uid !== uid || !Array.isArray(current.pendingSlugs)) return;
  const clearedSet = new Set(slugs.filter(Boolean));
  const remaining = current.pendingSlugs.filter((s) => !clearedSet.has(s));
  writeHistoryOwnerMeta({ uid, pendingSlugs: remaining });
}

export function getPendingHistoryItemsForUser(uid: string): WatchHistoryItem[] {
  if (!uid || typeof window === "undefined") return [];
  const current = readHistoryOwnerMeta();
  if (!current || current.uid !== uid || !Array.isArray(current.pendingSlugs) || current.pendingSlugs.length === 0) {
    return [];
  }
  const pendingSet = new Set(current.pendingSlugs);
  return getWatchHistory().filter((item) => item.slug && pendingSet.has(item.slug));
}

function isPureGuestSession(): boolean {
  if (typeof window === "undefined") return false;
  if (getCurrentAuthUserSync()) return false;
  try {
    return !localStorage.getItem(CACHED_AUTH_USER_KEY);
  } catch {
    return false;
  }
}

function readGuestHistorySlugs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GUEST_HISTORY_SLUGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string" && s.length > 0) : [];
  } catch {
    return [];
  }
}

function markSlugAsGuestOwned(slug: string): void {
  if (!slug || !isPureGuestSession()) return;
  try {
    const current = readGuestHistorySlugs().filter((s) => s !== slug);
    const updated = [slug, ...current].slice(0, MAX_HISTORY_STORAGE_ITEMS);
    localStorage.setItem(GUEST_HISTORY_SLUGS_KEY, JSON.stringify(updated));
  } catch {}
}

export function clearGuestHistorySlugs(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(GUEST_HISTORY_SLUGS_KEY);
  } catch {}
}

/**
 * Trả về các mục lịch sử được xem trực tiếp trong phiên khách hiện tại
 * (tách biệt hoàn toàn với dữ liệu sót lại từ tài khoản khác).
 */
export function getGuestOwnedWatchHistoryItems(): WatchHistoryItem[] {
  const guestSlugs = new Set(readGuestHistorySlugs());
  if (guestSlugs.size === 0) return [];
  return getWatchHistory().filter((item) => item.slug && guestSlugs.has(item.slug));
}

// Client-side debounce map to prevent rapid duplicate record-view calls on component re-renders
const clientViewThrottleMap = new Map<string, number>();

// Module-level in-memory cache tránh parse JSON lặp lại mỗi khi đọc lịch sử xem
const EMPTY_WATCH_HISTORY: WatchHistoryItem[] = [];
let memoryWatchHistory: WatchHistoryItem[] | null = null;

export function sortWatchHistory(items: WatchHistoryItem[]): WatchHistoryItem[] {
  if (!Array.isArray(items) || items.length === 0) return EMPTY_WATCH_HISTORY;
  return [...items].sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
}

function updateMemoryWatchHistory(list: WatchHistoryItem[]): WatchHistoryItem[] {
  memoryWatchHistory = list.length === 0 ? EMPTY_WATCH_HISTORY : sortWatchHistory(list);
  return memoryWatchHistory;
}

export function invalidateMemoryWatchHistory(): void {
  memoryWatchHistory = null;
}

export function setWatchHistoryFromSync(items: WatchHistoryItem[]): void {
  if (typeof window === "undefined") return;
  const previousLocalMap = new Map(getWatchHistory().map((i) => [i.slug, i]));
  const enriched = items.map((item) => {
    const prev = previousLocalMap.get(item.slug);
    const localWatched = item.slug ? getWatchedEpisodes(item.slug) : [];
    const mergedWatched = Array.from(
      new Set([
        ...localWatched,
        ...(Array.isArray(prev?.watchedEpisodes) ? prev.watchedEpisodes : []),
        ...(Array.isArray(item.watchedEpisodes) ? item.watchedEpisodes : []),
      ].filter(Boolean))
    );
    const preserveNextEp = Boolean(
      prev &&
      prev.episodeSlug === item.episodeSlug &&
      !item.nextEpisodeSlug &&
      prev.nextEpisodeSlug
    );
    return {
      ...item,
      ...(preserveNextEp
        ? {
            nextEpisodeSlug: prev!.nextEpisodeSlug,
            nextEpisodeName: prev!.nextEpisodeName,
          }
        : {}),
      watchedEpisodes: mergedWatched,
    };
  });
  const sorted = sortWatchHistory(enriched).slice(0, MAX_HISTORY_STORAGE_ITEMS);
  updateMemoryWatchHistory(sorted);
  clearGuestHistorySlugs();
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(sorted));

    // Đồng bộ các tập từ Cloud vào bản đồ tiến trình tập chi tiết nếu tiến độ Cloud mới hơn
    const allProgress = getAllEpisodeProgress();
    let hasEpProgressChange = false;
    for (const item of sorted) {
      if (item.slug && item.episodeSlug && typeof item.progressSeconds === "number") {
        if (!allProgress[item.slug]) {
          allProgress[item.slug] = {};
        }
        const existingEp = allProgress[item.slug][item.episodeSlug];
        const cloudUpdatedAt = Number(item.updatedAt) || 0;
        const localUpdatedAt = Number(existingEp?.updatedAt) || 0;

        // Chỉ cập nhật nếu Cloud có timestamp mới hơn hoặc máy này chưa có bản ghi
        const cloudProg = Math.floor(item.progressSeconds);
        const shouldApplyCloud =
          !existingEp ||
          (cloudUpdatedAt >= localUpdatedAt &&
            (cloudProg > 0 || (existingEp.progressSeconds || 0) === 0));
        if (shouldApplyCloud) {
          const isWatchedOnCloud =
            Array.isArray(item.watchedEpisodes) &&
            item.watchedEpisodes.includes(item.episodeSlug);
          const isCompleted = Boolean(
            existingEp?.isCompleted ||
              isWatchedOnCloud ||
              (item.durationSeconds &&
                item.durationSeconds > 0 &&
                Number.isFinite(item.durationSeconds) &&
                item.progressSeconds / item.durationSeconds >= 0.9)
          );
          allProgress[item.slug][item.episodeSlug] = {
            progressSeconds: cloudProg,
            durationSeconds:
              item.durationSeconds && item.durationSeconds > 0
                ? Math.floor(item.durationSeconds)
                : existingEp?.durationSeconds,
            updatedAt: cloudUpdatedAt || Date.now(),
            isCompleted,
            episodeName: item.episodeName || existingEp?.episodeName,
          };
          hasEpProgressChange = true;
          if (isCompleted) {
            markEpisodeAsWatched(item.slug, item.episodeSlug);
          }
        }
      }
    }
    if (hasEpProgressChange) {
      localStorage.setItem(EPISODES_PROGRESS_KEY, JSON.stringify(allProgress));
      window.dispatchEvent(new CustomEvent("watch-progress-updated", { detail: {} }));
    }

    // Đồng bộ danh sách các tập đã xem từ Cloud vào LocalStorage cho từng phim
    for (const item of sorted) {
      if (item.slug && Array.isArray(item.watchedEpisodes) && item.watchedEpisodes.length > 0) {
        const localWatched = getWatchedEpisodes(item.slug);
        const merged = Array.from(new Set([...localWatched, ...item.watchedEpisodes]));
        localStorage.setItem(`nanaflix_watched_eps_${item.slug}`, JSON.stringify(merged));
        window.dispatchEvent(
          new CustomEvent("watched-episodes-updated", {
            detail: { movieSlug: item.slug },
          })
        );
      }
    }
  } catch {}
  window.dispatchEvent(new CustomEvent("watch-history-updated"));
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === HISTORY_KEY) {
      invalidateMemoryWatchHistory();
      window.dispatchEvent(new CustomEvent("watch-history-updated"));
    }
  });
}

// Cấu trúc lưu tiến trình chi tiết của từng tập
export interface EpisodeProgressData {
  progressSeconds: number;
  durationSeconds?: number;
  updatedAt: number;
  isCompleted?: boolean;
  episodeName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

// Bản đồ lưu tiến trình chi tiết từng tập: { [movieSlug]: { [episodeSlug]: EpisodeProgressData } }
export interface EpisodeProgressMap {
  [movieSlug: string]: {
    [episodeSlug: string]: EpisodeProgressData;
  };
}

export const getAllEpisodeProgress = (): EpisodeProgressMap => {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(EPISODES_PROGRESS_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
};

export const saveEpisodeProgress = (
  movieSlug: string,
  episodeSlug: string,
  progressSeconds: number,
  durationSeconds?: number,
  meta?: {
    episodeName?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    isCompleted?: boolean;
  },
): void => {
  if (typeof window === "undefined" || !movieSlug || !episodeSlug) return;
  try {
    const all = getAllEpisodeProgress();
    if (!all[movieSlug]) {
      all[movieSlug] = {};
    }
    const existing = all[movieSlug][episodeSlug];
    const now = Date.now();

    // Không để dữ liệu cũ ghi đè dữ liệu mới hơn (nếu có bản ghi trong tương lai hơn 1 phút)
    if (existing?.updatedAt && existing.updatedAt > now + 60000) {
      return;
    }

    const flooredProg = Math.max(0, Math.floor(progressSeconds));
    const flooredDur =
      durationSeconds && durationSeconds > 0
        ? Math.floor(durationSeconds)
        : existing?.durationSeconds;

    const hasValidDuration = Boolean(
      flooredDur && Number.isFinite(flooredDur) && flooredDur > 0
    );

    const isCompleted = Boolean(
      meta?.isCompleted ||
      (existing?.isCompleted && meta?.isCompleted !== false) ||
      (hasValidDuration && flooredDur !== undefined && flooredProg / flooredDur >= 0.9)
    );

    all[movieSlug][episodeSlug] = {
      progressSeconds: flooredProg,
      durationSeconds: flooredDur,
      updatedAt: now,
      isCompleted,
      episodeName: meta?.episodeName || existing?.episodeName,
      seasonNumber:
        meta?.seasonNumber !== undefined
          ? meta.seasonNumber
          : existing?.seasonNumber,
      episodeNumber:
        meta?.episodeNumber !== undefined
          ? meta.episodeNumber
          : existing?.episodeNumber,
    };

    localStorage.setItem(EPISODES_PROGRESS_KEY, JSON.stringify(all));

    // Nếu tập đã hoàn tất (>= 90%), đồng bộ ngay vào danh sách đã xem
    if (isCompleted) {
      markEpisodeAsWatched(movieSlug, episodeSlug);

      // Đẩy cập nhật tập đã xem lên Supabase ngay lập tức nếu user đã đăng nhập
      const activeUser = getCurrentAuthUserSync();
      if (activeUser && syncHandler) {
        const currentList = getWatchHistory();
        const currentItem = currentList.find((i) => i.slug === movieSlug);
        if (currentItem) {
          const updatedItem: WatchHistoryItem = {
            ...currentItem,
            episodeSlug,
            episodeName: meta?.episodeName || currentItem.episodeName,
            progressSeconds: flooredProg,
            durationSeconds: flooredDur,
            updatedAt: now,
            watchedEpisodes: getWatchedEpisodes(movieSlug),
          };
          syncHandler.saveItem(activeUser.uid, updatedItem, 30000);
        }
      }
    }
  } catch (error) {
    console.error("Lỗi lưu tiến trình tập:", error);
  }
};

export function findEpisodeProgressEntry(
  movieEpisodesProgress: Record<string, EpisodeProgressData> | undefined,
  episodeSlug?: string,
  episodeName?: string,
  fallbackNumber?: number | null,
): EpisodeProgressData | undefined {
  if (!movieEpisodesProgress) return undefined;
  const exactMatch = episodeSlug ? movieEpisodesProgress[episodeSlug] : undefined;

  if (isFullEpisodeLabel(episodeSlug) || isFullEpisodeLabel(episodeName)) {
    return exactMatch;
  }

  const targetNum =
    (episodeSlug ? extractEpisodeNumber(episodeSlug) : null) ??
    (episodeName ? extractEpisodeNumber(episodeName) : null) ??
    (fallbackNumber ?? null);
  if (targetNum === null) return exactMatch;

  // Chọn bản ghi có updatedAt mới nhất trong số các bản ghi cùng số tập (hỗ trợ đồng bộ giữa các server Lồng Tiếng / Thuyết Minh)
  let bestMatch: EpisodeProgressData | undefined = exactMatch;
  for (const [key, data] of Object.entries(movieEpisodesProgress)) {
    if (!data) continue;
    if (isFullEpisodeLabel(key) || isFullEpisodeLabel(data.episodeName)) continue;
    const entryNum =
      extractEpisodeNumber(key) ?? extractEpisodeNumber(data.episodeName);
    if (entryNum === targetNum) {
      if (!bestMatch || (data.updatedAt || 0) > (bestMatch.updatedAt || 0)) {
        bestMatch = data;
      }
    }
  }
  return bestMatch;
}

export const getEpisodeProgress = (movieSlug: string, episodeSlug: string): number => {
  if (typeof window === "undefined" || !movieSlug || !episodeSlug) return 0;
  try {
    const all = getAllEpisodeProgress();
    const epData = findEpisodeProgressEntry(all[movieSlug], episodeSlug);
    return epData?.progressSeconds || 0;
  } catch {
    return 0;
  }
};

export const getMovieEpisodesProgress = (
  movieSlug: string,
): Record<string, EpisodeProgressData> => {
  if (typeof window === "undefined" || !movieSlug) return {};
  try {
    const all = getAllEpisodeProgress();
    return all[movieSlug] || {};
  } catch {
    return {};
  }
};

export const MIN_CONTINUE_WATCHING_PROGRESS_SECONDS = 10;

const SERIES_EPISODE_NUMBER_REGEX = /^(?:(?:tập|tap|ep)[-_\s]*)?(\d+)(?:[-_\s]+\d+)?$/i;

function extractStrictSeriesEpisodeNumber(value?: string): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || isFullEpisodeLabel(trimmed)) return null;
  const match = trimmed.match(SERIES_EPISODE_NUMBER_REGEX);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) ? num : null;
}

function isSubsequentSeriesEpisode(item: WatchHistoryItem): boolean {
  if (item.type === "single" || item.type === "phim-le") return false;
  if (isFullEpisodeLabel(item.episodeName) || isFullEpisodeLabel(item.episodeSlug)) return false;
  const epNum =
    extractStrictSeriesEpisodeNumber(item.episodeName) ??
    extractStrictSeriesEpisodeNumber(item.episodeSlug);
  return epNum !== null && epNum >= 2;
}

/**
 * Kiểm tra tập/phim đã xem xong (>= 95% thời lượng) chưa.
 */
export function isContinueWatchingEpisodeFinished(item: WatchHistoryItem): boolean {
  return Boolean(
    item.durationSeconds &&
      item.durationSeconds > 0 &&
      typeof item.progressSeconds === "number" &&
      (item.progressSeconds / item.durationSeconds) * 100 >= 95
  );
}

/**
 * Xác định mục lịch sử có đủ điều kiện hiển thị trong "Tiếp tục xem" (đang xem dở hoặc còn tập kế tiếp).
 */
export function isContinueWatchingItem(item: WatchHistoryItem): boolean {
  const progress = typeof item.progressSeconds === "number" ? item.progressSeconds : 0;
  const hasNextEpisode = Boolean(item.nextEpisodeSlug);

  if (isContinueWatchingEpisodeFinished(item)) {
    // Phim bộ còn tập kế tiếp -> giữ lại trên "Tiếp tục xem" để gợi ý chuyển tập tiếp theo
    return hasNextEpisode;
  }

  // Không hiện phim mới click mở 0 giây (< 10s), trừ khi là phim bộ đang theo dõi
  const hasWatchedPrevEpisodes =
    (Array.isArray(item.watchedEpisodes) && item.watchedEpisodes.length > 0) ||
    (typeof window !== "undefined" && Boolean(item.slug) && getWatchedEpisodes(item.slug).length > 0);
  if (progress < MIN_CONTINUE_WATCHING_PROGRESS_SECONDS) {
    let hasSeriesProgress = hasWatchedPrevEpisodes || isSubsequentSeriesEpisode(item);
    if (!hasSeriesProgress && typeof window !== "undefined" && item.slug) {
      const epProgressMap = getMovieEpisodesProgress(item.slug);
      hasSeriesProgress = Object.values(epProgressMap).some(
        (ep) =>
          (ep?.progressSeconds || 0) >= MIN_CONTINUE_WATCHING_PROGRESS_SECONDS ||
          Boolean(ep?.isCompleted),
      );
    }
    return Boolean(hasSeriesProgress && (hasNextEpisode || item.episodeSlug || item.episodeName));
  }

  return true;
}

export const getWatchHistory = (): WatchHistoryItem[] => {
  if (typeof window === "undefined") return [];
  if (memoryWatchHistory !== null) {
    return memoryWatchHistory;
  }
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) {
      return updateMemoryWatchHistory([]);
    }
    const parsed = JSON.parse(raw);
    return updateMemoryWatchHistory(Array.isArray(parsed) ? parsed : []);
  } catch (error) {
    console.error("Lỗi đọc lịch sử xem:", error);
    return updateMemoryWatchHistory([]);
  }
};

export const saveWatchHistory = (
  item: Omit<WatchHistoryItem, "updatedAt"> & { updatedAt?: number },
): void => {
  if (typeof window === "undefined" || !item.slug) return;
  try {
    const list = getWatchHistory();
    const existing = list.find((i) => i.slug === item.slug);
    const filtered = list.filter((i) => i.slug !== item.slug);

    // Không để tiêu đề bị giáng cấp về slug nếu đã có tên tiếng Việt đầy đủ
    const finalTitle =
      item.title && item.title !== item.slug
        ? item.title
        : existing?.title && existing.title !== item.slug
        ? existing.title
        : item.title || item.slug;

    // Ưu tiên poster TMDb CDN chính hãng:
    // 1. Nếu existing đã có link TMDb, giữ nguyên TMDb và TUYỆT ĐỐI không giáng cấp về link phimimg/nguonc chậm
    // 2. Nếu item mới có poster thật (khác default-), dùng poster của item mới
    // 3. Fallback về existing hoặc default-poster
    let finalPoster = item.poster || existing?.poster || "/default-poster.jpg";
    if (existing?.poster && existing.poster.includes("image.tmdb.org") && (!item.poster || !item.poster.includes("image.tmdb.org"))) {
      finalPoster = existing.poster;
    } else if (item.poster && !item.poster.includes("default-")) {
      finalPoster = item.poster;
    } else if (existing?.poster && !existing.poster.includes("default-")) {
      finalPoster = existing.poster;
    }

    const finalThumb =
      existing?.thumb && existing.thumb.includes("image.tmdb.org") && (!item.thumb || !item.thumb.includes("image.tmdb.org"))
        ? existing.thumb
        : item.thumb || existing?.thumb;

    const isDifferentEpisode = Boolean(
      item.episodeSlug && existing?.episodeSlug && item.episodeSlug !== existing.episodeSlug
    );
    const resolvedProgressSeconds =
      item.progressSeconds !== undefined
        ? item.progressSeconds
        : isDifferentEpisode
        ? getEpisodeProgress(item.slug, item.episodeSlug!)
        : existing?.progressSeconds;

    const resolvedDurationSeconds =
      item.durationSeconds !== undefined
        ? item.durationSeconds
        : isDifferentEpisode
        ? undefined
        : existing?.durationSeconds;

    const resolvedWatchedEpisodes = Array.from(
      new Set([
        ...getWatchedEpisodes(item.slug),
        ...(Array.isArray(existing?.watchedEpisodes) ? existing.watchedEpisodes : []),
        ...(Array.isArray(item.watchedEpisodes) ? item.watchedEpisodes : []),
      ].filter(Boolean))
    );

    const resolvedNextEpisodeSlug =
      "nextEpisodeSlug" in item
        ? (item.nextEpisodeSlug || undefined)
        : isDifferentEpisode
        ? undefined
        : existing?.nextEpisodeSlug;

    const resolvedNextEpisodeName =
      "nextEpisodeName" in item
        ? (item.nextEpisodeName || undefined)
        : isDifferentEpisode
        ? undefined
        : existing?.nextEpisodeName;

    const newItem: WatchHistoryItem = {
      ...existing,
      ...item,
      title: finalTitle,
      poster: finalPoster,
      thumb: finalThumb,
      actor: item.actor || existing?.actor,
      country: item.country || existing?.country,
      category: item.category || existing?.category,
      type: item.type || existing?.type,
      nextEpisodeSlug: resolvedNextEpisodeSlug,
      nextEpisodeName: resolvedNextEpisodeName,
      progressSeconds: resolvedProgressSeconds,
      durationSeconds: resolvedDurationSeconds,
      watchedEpisodes: resolvedWatchedEpisodes,
      updatedAt: item.updatedAt || Date.now(),
    };

    const updated = [newItem, ...filtered].slice(0, MAX_HISTORY_STORAGE_ITEMS);
    updateMemoryWatchHistory(updated);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    markSlugAsGuestOwned(newItem.slug);
    const activeUser = getCurrentAuthUserSync();
    markHistorySlugPendingForUser(
      activeUser?.uid || getCachedAuthUidForHistory(),
      newItem.slug,
    );
    window.dispatchEvent(new CustomEvent("watch-history-updated"));

    // Tự động đẩy lên Cloud nếu người dùng đã đăng nhập Google (đã lưu trực tiếp vào watch_history)
    if (activeUser) {
      syncHandler?.saveItem(activeUser.uid, newItem, 30000);
    } else {
      // Dành riêng cho khách vãng lai (Guest): Ghi nhận lượt xem qua anonymousId để phục vụ Trending cộng đồng
      try {
        const nowMs = Date.now();
        const lastRecorded = clientViewThrottleMap.get(newItem.slug) || 0;
        if (nowMs - lastRecorded >= 30000) {
          clientViewThrottleMap.set(newItem.slug, nowMs);
          (async () => {
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            let userId: string | undefined = undefined;
            const authInst =
              getSyncedAuthInstance() ||
              (getCachedAuthUidForHistory() ? await getOrLoadAuthInstance() : null);
            if (authInst) {
              if (!authInst.currentUser && typeof authInst.authStateReady === "function") {
                await Promise.race([
                  authInst.authStateReady(),
                  new Promise((resolve) => setTimeout(resolve, 2000)),
                ]).catch(() => {});
              }
              if (authInst.currentUser) {
                userId = authInst.currentUser.uid;
              }
            }
            // Nếu sau khi chờ authStateReady phát hiện đã đăng nhập -> chuyển sang syncHandler, không gọi record-view
            if (userId) {
              syncHandler?.saveItem(userId, newItem, 30000);
              return;
            }

            const anonymousId = getOrCreateAnonymousId();
            await fetch("/api/record-view", {
              method: "POST",
              headers,
              body: JSON.stringify({
                slug: newItem.slug,
                title: newItem.title,
                poster: newItem.poster,
                year: newItem.year,
                quality: newItem.quality,
                category: newItem.category,
                episodeSlug: newItem.episodeSlug,
                episodeName: newItem.episodeName,
                progressSeconds: newItem.progressSeconds,
                durationSeconds: newItem.durationSeconds,
                anonymousId,
              }),
              keepalive: true,
            }).catch(() => {});
          })().catch(() => {});
        }
      } catch {
        // Ignore
      }
    }
  } catch (error) {
    console.error("Lỗi lưu lịch sử xem:", error);
  }
};

/**
 * Cập nhật URL poster tối ưu (ví dụ TMDb CDN chính hãng) cho mục lịch sử đã lưu,
 * giúp các lần tải trang sau hiển thị ngay 0ms từ cache trình duyệt mà không cần fallback.
 */
export const updateWatchHistoryPoster = (slug: string, posterUrl: string): void => {
  if (typeof window === "undefined" || !slug || !posterUrl || posterUrl.includes("default-")) return;
  try {
    const list = getWatchHistory();
    const item = list.find((i) => i.slug === slug);
    if (!item || item.poster === posterUrl) return;

    item.poster = posterUrl;
    updateMemoryWatchHistory(list);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {}
};

export const saveWatchProgress = (
  slug: string,
  progressSeconds: number,
  durationSeconds?: number,
  episodeSlug?: string,
  extraMeta?: {
    title?: string;
    poster?: string;
    thumb?: string;
    episodeName?: string;
    nextEpisodeSlug?: string;
    nextEpisodeName?: string;
    year?: number | string;
    quality?: string;
    category?: string;
    seasonNumber?: number;
    episodeNumber?: number;
  },
  forceSync?: boolean,
  isEnded?: boolean,
): void => {
  if (typeof window === "undefined" || !slug) return;
  // Không lưu nếu thời gian xem < 2s trừ khi có forceSync (tránh ghi đè giả lúc mới tải)
  if (progressSeconds < 2 && !forceSync) return;

  try {
    const list = getWatchHistory();
    const existing = list.find((i) => i.slug === slug);
    const now = Date.now();
    let targetItem: WatchHistoryItem;

    if (existing) {
      existing.progressSeconds = Math.floor(progressSeconds);
      if (durationSeconds && durationSeconds > 0) {
        existing.durationSeconds = Math.floor(durationSeconds);
      }
      if (episodeSlug) {
        existing.episodeSlug = episodeSlug;
        // Cập nhật tên tập mới tương ứng khi đổi tập
        if (extraMeta?.episodeName) {
          existing.episodeName = extraMeta.episodeName;
        }
      }
      if (extraMeta && "nextEpisodeSlug" in extraMeta) {
        existing.nextEpisodeSlug = extraMeta.nextEpisodeSlug || undefined;
        existing.nextEpisodeName = extraMeta.nextEpisodeName || undefined;
      }
      if (extraMeta?.title && (existing.title === slug || !existing.title)) {
        existing.title = extraMeta.title;
      }
      if (extraMeta?.poster && (!existing.poster || existing.poster.includes("default-"))) {
        existing.poster = extraMeta.poster;
      }
      if (extraMeta?.thumb && !existing.thumb) {
        existing.thumb = extraMeta.thumb;
      }
      if (extraMeta?.episodeName && !existing.episodeName) {
        existing.episodeName = extraMeta.episodeName;
      }
      if (extraMeta?.year && !existing.year) {
        existing.year = extraMeta.year;
      }
      if (extraMeta?.quality && (!existing.quality || existing.quality === "HD")) {
        existing.quality = extraMeta.quality;
      }
      if (extraMeta?.category && !existing.category) {
        existing.category = extraMeta.category;
      }
      existing.updatedAt = now;
      existing.watchedEpisodes = Array.from(
        new Set([
          ...getWatchedEpisodes(slug),
          ...(Array.isArray(existing.watchedEpisodes) ? existing.watchedEpisodes : []),
        ].filter(Boolean))
      );
      targetItem = existing;
    } else {
      targetItem = {
        slug,
        title: extraMeta?.title || slug,
        poster: extraMeta?.poster || "/default-poster.jpg",
        thumb: extraMeta?.thumb,
        episodeSlug,
        episodeName: extraMeta?.episodeName,
        nextEpisodeSlug: extraMeta?.nextEpisodeSlug || undefined,
        nextEpisodeName: extraMeta?.nextEpisodeName || undefined,
        year: extraMeta?.year,
        quality: extraMeta?.quality || "HD",
        category: extraMeta?.category,
        progressSeconds: Math.floor(progressSeconds),
        durationSeconds: durationSeconds && durationSeconds > 0 ? Math.floor(durationSeconds) : undefined,
        watchedEpisodes: getWatchedEpisodes(slug),
        updatedAt: now,
      };
    }

    // Luôn lưu tiến trình riêng biệt cho tập đó trước (tránh mất tích xanh mới hoàn thành khi sync Cloud)
    if (episodeSlug) {
      const isCompletedNow = Boolean(
        durationSeconds && durationSeconds > 0 && progressSeconds / durationSeconds >= 0.9
      );
      saveEpisodeProgress(slug, episodeSlug, progressSeconds, durationSeconds, {
        episodeName: extraMeta?.episodeName,
        seasonNumber: extraMeta?.seasonNumber,
        episodeNumber: extraMeta?.episodeNumber,
        ...(isCompletedNow ? { isCompleted: true } : {}),
      });
      targetItem.watchedEpisodes = Array.from(
        new Set([
          ...getWatchedEpisodes(slug),
          ...(Array.isArray(targetItem.watchedEpisodes) ? targetItem.watchedEpisodes : []),
        ].filter(Boolean))
      );
    }

    // Đưa phim vừa xem lên đầu danh sách
    const filtered = list.filter((i) => i.slug !== slug);
    const updated = [targetItem, ...filtered].slice(0, MAX_HISTORY_STORAGE_ITEMS);
    updateMemoryWatchHistory(updated);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    markSlugAsGuestOwned(slug);
    const progressAuthUser = getCurrentAuthUserSync();
    markHistorySlugPendingForUser(
      progressAuthUser?.uid || getCachedAuthUidForHistory(),
      slug,
    );

    // Phát sự kiện realtime cho toàn bộ trang
    window.dispatchEvent(
      new CustomEvent("watch-progress-updated", {
        detail: { slug, episodeSlug, progressSeconds: Math.floor(progressSeconds) },
      })
    );
    window.dispatchEvent(new CustomEvent("watch-history-updated"));

    // Tự động đồng bộ số phút lên Cloud nếu đã đăng nhập Google (debounce 150s + dirty check khi đang xem liên tục, gửi ngay khi pause/ended)
    if (progressAuthUser) {
      syncHandler?.saveItem(progressAuthUser.uid, targetItem, 150000, { force: forceSync, isEnded });
    }
  } catch (error) {
    console.error("Lỗi lưu tiến trình xem:", error);
  }
};

// Cờ và danh sách slug đã hydrate trong phiên chống gọi lặp lại
let isHydratingWatchHistory = false;
const hydratedHistorySlugsInSession = new Set<string>();

/**
 * Tự động bù đắp thông tin (Tiêu đề, Poster, Thumbnail, Tên tập phim lẻ) cho các phim lịch sử cũ bị thiếu
 */
export async function autoHydrateWatchHistory(): Promise<void> {
  if (typeof window === "undefined" || isHydratingWatchHistory) return;
  const list = getWatchHistory();
  const needHydration = list.filter((item) => {
    if (hydratedHistorySlugsInSession.has(item.slug)) return false;
    const isMissingTitle = !item.title || item.title === item.slug;
    const hasValidImage =
      (Boolean(item.poster) && !item.poster!.includes("default-")) ||
      (Boolean(item.thumb) && !item.thumb!.includes("default-"));
    const isMissingImage = !hasValidImage;
    const isMissingEpisodeName =
      (!item.episodeName || item.episodeName.trim() === "") &&
      (item.type === "single" || item.type === "phim-le");
    return isMissingTitle || isMissingImage || isMissingEpisodeName;
  });

  if (needHydration.length === 0) return;

  const uniqueSlugs = Array.from(new Set(needHydration.map((i) => i.slug))).slice(0, 20);
  if (uniqueSlugs.length === 0) return;

  // Đánh dấu đã fetch trong session để chống tạo vòng lặp vô hạn
  uniqueSlugs.forEach((s) => hydratedHistorySlugsInSession.add(s));

  isHydratingWatchHistory = true;
  try {
    const res = await fetch(`/api/movies/meta?slugs=${encodeURIComponent(uniqueSlugs.join(","))}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return;

    const data = await res.json();
    if (!data.success || !data.movies) return;

    let hasChanges = false;
    const changedItems: WatchHistoryItem[] = [];
    const currentList = getWatchHistory();
    const updatedList = currentList.map((item) => {
      const meta = data.movies[item.slug];
      if (!meta) return item;

      let changed = false;
      const updatedItem = { ...item };

      if (meta.title && (!item.title || item.title === item.slug)) {
        updatedItem.title = meta.title;
        changed = true;
      }
      if (meta.poster && meta.poster.includes("image.tmdb.org") && item.poster !== meta.poster) {
        updatedItem.poster = meta.poster;
        changed = true;
      } else if (meta.poster && (!item.poster || item.poster.includes("default-"))) {
        updatedItem.poster = meta.poster;
        changed = true;
      }
      if (meta.thumb && meta.thumb.includes("image.tmdb.org") && item.thumb !== meta.thumb) {
        updatedItem.thumb = meta.thumb;
        changed = true;
      } else if (meta.thumb && !item.thumb) {
        updatedItem.thumb = meta.thumb;
        changed = true;
      }
      if (meta.year && !item.year) {
        updatedItem.year = meta.year;
        changed = true;
      }
      if (meta.quality && (!item.quality || item.quality === "HD")) {
        updatedItem.quality = meta.quality;
        changed = true;
      }
      if (meta.category && !item.category) {
        updatedItem.category = meta.category;
        changed = true;
      }
      if (meta.type && !item.type) {
        updatedItem.type = meta.type;
        changed = true;
      }

      // Chuẩn hóa nhãn tập cho PHIM LẺ:
      // Nếu episodeName rỗng/null/undefined VÀ phim là phim lẻ (isSingle / type === "single" / typeName === "Phim lẻ" / "Phim rạp")
      // TUYỆT ĐỐI KHÔNG gán "Full" cho phim bộ!
      const isSingleMovie =
        meta.isSingle === true ||
        meta.type === "single" ||
        meta.typeName === "Phim lẻ" ||
        meta.typeName === "Phim rạp" ||
        item.type === "single";

      if ((!updatedItem.episodeName || updatedItem.episodeName.trim() === "") && isSingleMovie) {
        updatedItem.episodeName = "Full";
        changed = true;
      }

      if (changed) {
        hasChanges = true;
        changedItems.push(updatedItem);
      }

      return updatedItem;
    });

    if (hasChanges) {
      updateMemoryWatchHistory(updatedList);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updatedList));
      window.dispatchEvent(new CustomEvent("watch-history-updated"));

      // Đẩy metadata cập nhật lên Cloud trong 1 batch duy nhất nếu có auth
      const hydrateAuthUser = getCurrentAuthUserSync();
      if (hydrateAuthUser && changedItems.length > 0) {
        syncHandler?.saveItemsBatch(hydrateAuthUser.uid, changedItems);
      }
    }
  } catch (err) {
    console.warn("Lỗi autoHydrateWatchHistory:", err);
  } finally {
    isHydratingWatchHistory = false;
  }
}

export const getWatchProgress = (slug: string, episodeSlug?: string): number => {
  if (typeof window === "undefined" || !slug) return 0;
  try {
    // 1. Kiểm tra tiến trình lưu riêng của tập này trước
    if (episodeSlug) {
      const epProg = getEpisodeProgress(slug, episodeSlug);
      if (epProg > 0) return epProg;
    }
    // 2. Fallback sang mục lịch sử tổng của phim nếu khớp tập
    const list = getWatchHistory();
    const existing = list.find((i) => i.slug === slug);
    if (!existing) return 0;
    if (episodeSlug) {
      if (!existing.episodeSlug) return 0;
      if (existing.episodeSlug !== episodeSlug) {
        if (isFullEpisodeLabel(episodeSlug) || isFullEpisodeLabel(existing.episodeSlug)) {
          return 0;
        }
        const targetNum = extractEpisodeNumber(episodeSlug);
        const existingNum =
          extractEpisodeNumber(existing.episodeSlug) ??
          extractEpisodeNumber(existing.episodeName);
        if (targetNum === null || existingNum !== targetNum) {
          return 0;
        }
      }
    }
    return existing.progressSeconds || 0;
  } catch {
    return 0;
  }
};

export const removeWatchHistoryItem = (slug: string): void => {
  if (typeof window === "undefined" || !slug) return;
  try {
    const list = getWatchHistory();
    const updated = list.filter((i) => i.slug !== slug);
    updateMemoryWatchHistory(updated);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    try {
      const remainingGuest = readGuestHistorySlugs().filter((s) => s !== slug);
      if (remainingGuest.length > 0) {
        localStorage.setItem(GUEST_HISTORY_SLUGS_KEY, JSON.stringify(remainingGuest));
      } else {
        localStorage.removeItem(GUEST_HISTORY_SLUGS_KEY);
      }
    } catch {}
    window.dispatchEvent(new CustomEvent("watch-history-updated"));

    const removeAuthUser = getCurrentAuthUserSync();
    const activeUid = removeAuthUser?.uid || getCachedAuthUidForHistory();
    if (activeUid) {
      clearHistoryPendingSlugs(activeUid, [slug]);
    }
    if (removeAuthUser) {
      syncHandler?.removeItem(removeAuthUser.uid, slug);
    }
  } catch (error) {
    console.error("Lỗi xoá mục lịch sử:", error);
  }
};

export const clearLocalWatchHistoryOnly = (): void => {
  if (typeof window === "undefined") return;
  try {
    hydratedHistorySlugsInSession.clear();
    updateMemoryWatchHistory([]);
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(EPISODES_PROGRESS_KEY);
    clearGuestHistorySlugs();
    writeHistoryOwnerMeta(null);
    // Dọn sạch danh sách tập đã xem để phân lập tuyệt đối giữa các tài khoản
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith("nanaflix_watched_eps_")) {
        localStorage.removeItem(key);
      }
    }
    window.dispatchEvent(new CustomEvent("watch-history-updated"));
  } catch (error) {
    console.error("Lỗi xoá lịch sử local:", error);
  }
};

export const clearWatchHistory = (): void => {
  if (typeof window === "undefined") return;
  try {
    hydratedHistorySlugsInSession.clear();
    updateMemoryWatchHistory([]);
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(EPISODES_PROGRESS_KEY);
    clearGuestHistorySlugs();
    writeHistoryOwnerMeta(null);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith("nanaflix_watched_eps_")) {
        localStorage.removeItem(key);
      }
    }
    window.dispatchEvent(new CustomEvent("watch-history-updated"));

    const clearAuthUser = getCurrentAuthUserSync();
    if (clearAuthUser) {
      syncHandler?.clearAll(clearAuthUser.uid);
    }
  } catch (error) {
    console.error("Lỗi xoá toàn bộ lịch sử:", error);
  }
};
