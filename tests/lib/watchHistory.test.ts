/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock window and localStorage for node:test environment BEFORE imports
const storage: Record<string, string> = {};
const listeners: Record<string, Array<(...args: any[]) => void>> = {};

// @ts-expect-error test mock
globalThis.window = {
  addEventListener: (event: string, cb: any) => {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(cb);
  },
  removeEventListener: (event: string, cb: any) => {
    if (listeners[event]) {
      listeners[event] = listeners[event].filter((f) => f !== cb);
    }
  },
  dispatchEvent: (event: any) => {
    const type = event.type || event;
    if (listeners[type]) {
      listeners[type].forEach((cb) => cb(event));
    }
    return true;
  },
};

// @ts-expect-error test mock
globalThis.CustomEvent = class CustomEvent {
  type: string;
  detail: any;
  constructor(type: string, params?: { detail?: any }) {
    this.type = type;
    this.detail = params?.detail;
  }
};

// @ts-expect-error test mock
globalThis.localStorage = {
  getItem: (key: string) => storage[key] || null,
  setItem: (key: string, val: string) => { storage[key] = String(val); },
  removeItem: (key: string) => { delete storage[key]; },
  clear: () => { Object.keys(storage).forEach((k) => delete storage[k]); },
};

import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  saveWatchHistory,
  saveWatchProgress,
  getWatchHistory,
  setWatchHistoryFromSync,
  getEpisodeProgress,
  getAllEpisodeProgress,
  findEpisodeProgressEntry,
  getWatchProgress,
  getGuestOwnedWatchHistoryItems,
  invalidateMemoryWatchHistory,
  MAX_HISTORY_STORAGE_ITEMS,
} from "@/lib/watchHistory";
import { markEpisodeAsWatched } from "@/lib/episodeTracker";
import {
  mergeWatchedEpisodesForCloud,
  mergeGuestWatchHistoryWithCloud,
} from "@/lib/cloudSync";
import {
  isContinueWatchingItem,
  MIN_CONTINUE_WATCHING_PROGRESS_SECONDS,
} from "@/components/movies/ContinueWatchingRow";

describe("Nanaflix Watch History — Regression & Invariant Tests", () => {
  beforeEach(() => {
    Object.keys(storage).forEach((k) => delete storage[k]);
    invalidateMemoryWatchHistory();
  });

  it("1. Lưu 50 phim: xác minh không còn cắt ở 20, lưu đủ 50 bản ghi", () => {
    for (let i = 1; i <= 50; i++) {
      saveWatchHistory({
        slug: `movie-${i}`,
        title: `Phim Số ${i}`,
        poster: `https://example.com/poster-${i}.jpg`,
        updatedAt: 1000 + i,
      });
    }

    const history = getWatchHistory();
    assert.equal(history.length, 50, "Lịch sử phải lưu đủ 50 phim, không bị cắt cụt ở 20");
    assert.equal(history[0].slug, "movie-50", "Phim vừa xem gần nhất phải nằm ở vị trí đầu tiên (MRU)");
    assert.equal(history[49].slug, "movie-1", "Phim xem sớm nhất phải nằm ở cuối danh sách");
  });

  it("2. MRU invariant: xem lại phim thứ 35, phim đó lên đầu, tổng số vẫn là 50 (không duplicate)", () => {
    for (let i = 1; i <= 50; i++) {
      saveWatchHistory({
        slug: `movie-${i}`,
        title: `Phim Số ${i}`,
        poster: `https://example.com/poster-${i}.jpg`,
        updatedAt: 1000 + i,
      });
    }

    // Xem lại movie-35 với tiến độ mới và thời điểm mới
    const targetSlug = "movie-35";
    saveWatchProgress(targetSlug, 1200, 7200, "tap-1");

    const history = getWatchHistory();
    assert.equal(history.length, 50, "Tổng số phim vẫn phải là 50 (không tạo duplicate)");
    assert.equal(history[0].slug, targetSlug, "Phim thứ 35 vừa xem lại phải được đưa lên đầu danh sách");
    assert.equal(history[0].progressSeconds, 1200, "Tiến độ xem của phim phải được cập nhật");
    assert.equal(history[0].episodeSlug, "tap-1", "Tập phim phải được cập nhật");

    // Đảm bảo movie-35 chỉ xuất hiện duy nhất 1 lần trong mảng
    const occurrences = history.filter((m) => m.slug === targetSlug);
    assert.equal(occurrences.length, 1, "Movie 35 chỉ được xuất hiện đúng 1 lần");
  });

  it("3. Tiến độ tập: chuyển từ tập 1 sang tập 2 mà tiến độ từng tập vẫn nguyên vẹn", () => {
    const slug = "series-test";

    // Xem tập 1: 500 giây / 2700 giây
    saveWatchProgress(slug, 500, 2700, "tap-1");
    assert.equal(getEpisodeProgress(slug, "tap-1"), 500);

    // Chuyển sang tập 2: 120 giây / 2700 giây
    saveWatchProgress(slug, 120, 2700, "tap-2");
    assert.equal(getEpisodeProgress(slug, "tap-2"), 120);

    // Kiểm tra tập 1 vẫn giữ nguyên 500 giây
    assert.equal(getEpisodeProgress(slug, "tap-1"), 500, "Tiến độ tập 1 phải được bảo toàn độc lập khi chuyển sang tập 2");

    // Xem cả bản đồ chi tiết
    const epMap = getAllEpisodeProgress();
    assert.ok(epMap[slug], "Phải có bản ghi cho series-test trong epMap");
    assert.equal(epMap[slug]["tap-1"].progressSeconds, 500);
    assert.equal(epMap[slug]["tap-2"].progressSeconds, 120);
  });

  it("4. Phim đạt 96%: không còn trong Tiếp tục xem nhưng vẫn còn trong Lịch sử xem", () => {
    // Phim A: xem 50% (1800s / 3600s) -> phải xuất hiện ở Tiếp tục xem
    const itemA = {
      slug: "movie-in-progress",
      title: "Đang xem dở",
      poster: "https://example.com/a.jpg",
      progressSeconds: 1800,
      durationSeconds: 3600,
      updatedAt: Date.now(),
    };
    saveWatchHistory(itemA);

    // Phim B: xem 96% (3456s / 3600s) -> >= 95%, loại khỏi Tiếp tục xem
    const itemB = {
      slug: "movie-completed",
      title: "Đã xem xong",
      poster: "https://example.com/b.jpg",
      progressSeconds: 3456,
      durationSeconds: 3600,
      updatedAt: Date.now() + 10,
    };
    saveWatchHistory(itemB);

    const history = getWatchHistory();
    assert.equal(history.length, 2, "Cả 2 phim đều phải có trong Lịch sử xem");

    // Kiểm tra isContinueWatchingItem
    assert.equal(isContinueWatchingItem(history[0]), false, "Phim đạt 96% phải trả về false cho isContinueWatchingItem");
    assert.equal(isContinueWatchingItem(history[1]), true, "Phim đạt 50% phải trả về true cho isContinueWatchingItem");

    const continueWatchingList = history.filter(isContinueWatchingItem);
    assert.equal(continueWatchingList.length, 1, "Hàng Tiếp tục xem chỉ hiển thị 1 phim đang xem dở");
    assert.equal(continueWatchingList[0].slug, "movie-in-progress");
  });

  it("5. History grid pagination: ban đầu hiển thị 20, nhấn xem thêm hiển thị 40 rồi 50", () => {
    const PAGE_SIZE = 20;
    // Tạo 50 bản ghi
    for (let i = 1; i <= 50; i++) {
      saveWatchHistory({
        slug: `grid-movie-${i}`,
        title: `Phim Grid ${i}`,
        poster: `https://example.com/poster-${i}.jpg`,
        updatedAt: 1000 + i,
      });
    }

    const history = getWatchHistory();
    assert.equal(history.length, 50);

    // Bước 1: Khởi tạo trang với visibleCount = 20
    let visibleCount = PAGE_SIZE;
    let displayed = history.slice(0, visibleCount);
    let hasMore = history.length > visibleCount;
    assert.equal(displayed.length, 20, "Ban đầu trang lịch sử chỉ hiển thị 20 card");
    assert.equal(hasMore, true, "Phải có nút xem thêm khi tổng số phim (50) > số hiển thị (20)");

    // Bước 2: Nhấn 'Xem thêm 20 phim' lần 1
    visibleCount += PAGE_SIZE;
    displayed = history.slice(0, visibleCount);
    hasMore = history.length > visibleCount;
    assert.equal(displayed.length, 40, "Sau khi nhấn xem thêm lần 1, hiển thị 40 card");
    assert.equal(hasMore, true, "Vẫn còn phim để xem thêm");

    // Bước 3: Nhấn 'Xem thêm 20 phim' lần 2
    visibleCount += PAGE_SIZE;
    displayed = history.slice(0, visibleCount);
    hasMore = history.length > visibleCount;
    assert.equal(displayed.length, 50, "Sau khi nhấn xem thêm lần 2, hiển thị trọn vẹn 50 card");
    assert.equal(hasMore, false, "Không còn nút xem thêm khi đã render toàn bộ 50 phim");
  });

  it("6. Tổng số phim phản ánh tổng lịch sử truy xuất (50), không phải số card đang hiển thị (20)", () => {
    for (let i = 1; i <= 50; i++) {
      saveWatchHistory({
        slug: `count-movie-${i}`,
        title: `Phim Count ${i}`,
        poster: `https://example.com/poster-${i}.jpg`,
        updatedAt: 1000 + i,
      });
    }

    const history = getWatchHistory();
    const visibleCount = 20;
    const displayed = history.slice(0, visibleCount);

    assert.equal(displayed.length, 20, "Số card render là 20");
    assert.equal(history.length, 50, "Header badge đếm tổng số phim phải là 50 chứ không phải 20");
  });

  it("7. Cloud sync: setWatchHistoryFromSync lưu trọn vẹn danh sách đến MAX_HISTORY_STORAGE_ITEMS (150)", () => {
    const cloudItems = [];
    for (let i = 1; i <= 150; i++) {
      cloudItems.push({
        slug: `cloud-movie-${i}`,
        title: `Cloud Movie ${i}`,
        poster: `https://example.com/cloud-${i}.jpg`,
        updatedAt: 5000 + i,
      });
    }

    setWatchHistoryFromSync(cloudItems);
    const stored = getWatchHistory();
    assert.equal(stored.length, 150, "setWatchHistoryFromSync phải lưu trọn vẹn 150 phim từ cloud, không cắt ở 20");
    assert.equal(stored[0].slug, "cloud-movie-150", "Sắp xếp theo updatedAt giảm dần");
    assert.equal(MAX_HISTORY_STORAGE_ITEMS, 150);
  });

  it("8. Cloud trả về rỗng và tài khoản mới: dọn sạch local history, không rò rỉ dữ liệu phiên trước", () => {
    // Phiên khách trước đó để lại 10 phim trong storage
    for (let i = 1; i <= 10; i++) {
      saveWatchHistory({
        slug: `guest-movie-${i}`,
        title: `Guest Movie ${i}`,
        poster: `https://example.com/guest-${i}.jpg`,
        updatedAt: 1000 + i,
      });
    }
    assert.equal(getWatchHistory().length, 10);

    // Khi người dùng mới đăng nhập với tài khoản mới tinh (cloud trả về rỗng []),
    // setWatchHistoryFromSync([]) dọn sạch local history để ngăn rò rỉ
    setWatchHistoryFromSync([]);
    assert.deepEqual(getWatchHistory(), [], "Lịch sử phải được dọn sạch về rỗng cho tài khoản mới");
  });

  it("9. Reload trang và khôi phục từ Storage: invalidateMemoryWatchHistory đọc lại đầy đủ", () => {
    for (let i = 1; i <= 45; i++) {
      saveWatchHistory({
        slug: `persist-movie-${i}`,
        title: `Persist Movie ${i}`,
        poster: `https://example.com/persist-${i}.jpg`,
        updatedAt: 2000 + i,
      });
    }

    // Mô phỏng reload trang: xóa biến bộ nhớ in-memory
    invalidateMemoryWatchHistory();

    const reloadedHistory = getWatchHistory();
    assert.equal(reloadedHistory.length, 45, "Sau khi reload trang, 45 bản ghi trong localStorage vẫn được đọc ra đầy đủ");
    assert.equal(reloadedHistory[0].slug, "persist-movie-45");
  });

  it("10. Series / Episode không tạo duplicate slug khi xem nhiều tập khác nhau", () => {
    const slug = "series-attack-on-titan";

    // Xem tập 1
    saveWatchProgress(slug, 300, 1440, "tap-1", { title: "Đại Chiến Titan", poster: "/aot.jpg" });
    // Xem tập 2
    saveWatchProgress(slug, 600, 1440, "tap-2", { title: "Đại Chiến Titan", poster: "/aot.jpg" });
    // Xem tập 3
    saveWatchProgress(slug, 900, 1440, "tap-3", { title: "Đại Chiến Titan", poster: "/aot.jpg" });

    const history = getWatchHistory();
    const seriesRecords = history.filter((m) => m.slug === slug);

    assert.equal(seriesRecords.length, 1, "Series chỉ được có 1 bản ghi duy nhất trong danh sách lịch sử tổng");
    assert.equal(seriesRecords[0].episodeSlug, "tap-3", "Bản ghi phải trỏ tới tập vừa xem gần nhất");
    assert.equal(seriesRecords[0].progressSeconds, 900);

    // Kiểm tra cả 3 tập đều lưu tiến độ riêng trong episode progress map
    assert.equal(getEpisodeProgress(slug, "tap-1"), 300);
    assert.equal(getEpisodeProgress(slug, "tap-2"), 600);
    assert.equal(getEpisodeProgress(slug, "tap-3"), 900);
  });

  it("11. Cloud sync with watchedEpisodes: setWatchHistoryFromSync khôi phục danh sách tập đã xem (tích xanh) khi đổi máy/cài lại Win", () => {
    const slug = "tham-tu-lung-danh-conan";
    const cloudWatchedEpisodes = ["tap-1", "tap-2", "tap-51", "tap-52", "tap-70"];

    // Giả lập máy mới cài lại Win (storage rỗng)
    storage[`nanaflix_watched_eps_${slug}`] = "";

    // Đồng bộ từ Cloud về
    setWatchHistoryFromSync([
      {
        slug,
        title: "Thám Tử Lừng Danh Conan",
        poster: "/conan.jpg",
        episodeSlug: "tap-70",
        progressSeconds: 1400,
        durationSeconds: 1500,
        updatedAt: Date.now(),
        watchedEpisodes: cloudWatchedEpisodes,
      },
    ]);

    // Kiểm tra danh sách tập đã xem được khôi phục thành công vào localStorage
    const restoredRaw = storage[`nanaflix_watched_eps_${slug}`];
    assert.ok(restoredRaw, "LocalStorage phải có bản ghi nanaflix_watched_eps_");
    const parsed = JSON.parse(restoredRaw);
    assert.deepEqual(parsed.sort(), cloudWatchedEpisodes.sort(), "Danh sách tập đã xem phải trùng khớp 100% với dữ liệu trên Cloud");
  });

  it("12. saveWatchProgress & saveWatchHistory không làm mất watchedEpisodes khi item truyền vào có mảng rỗng []", () => {
    const slug = "tham-tu-lung-danh-conan";
    setWatchHistoryFromSync([
      {
        slug,
        title: "Thám Tử Lừng Danh Conan",
        poster: "/conan.jpg",
        episodeSlug: "tap-70",
        progressSeconds: 1400,
        durationSeconds: 1500,
        updatedAt: 1000,
        watchedEpisodes: ["tap-69", "tap-70"],
      },
    ]);

    // Mở tập 71 lúc đầu có progress = 0 và item truyền watchedEpisodes = []
    saveWatchHistory({
      slug,
      title: "Thám Tử Lừng Danh Conan",
      poster: "/conan.jpg",
      episodeSlug: "tap-71",
      episodeName: "Tập 71",
      watchedEpisodes: [],
    });

    // Tiếp tục xem tập 71 ở 10s (saveWatchProgress)
    saveWatchProgress(slug, 10, 1500, "tap-71", { episodeName: "Tập 71" });

    const historyItem = getWatchHistory().find((i) => i.slug === slug);
    assert.ok(historyItem);
    assert.deepEqual((historyItem.watchedEpisodes || []).sort(), ["tap-69", "tap-70"]);

    // Xem xong tập 71 (>= 90%) -> phải cộng dồn tap-71 cùng tap-69, tap-70
    saveWatchProgress(slug, 1400, 1500, "tap-71", { episodeName: "Tập 71" }, true);
    const updatedItem = getWatchHistory().find((i) => i.slug === slug);
    assert.deepEqual((updatedItem?.watchedEpisodes || []).sort(), ["tap-69", "tap-70", "tap-71"]);
  });

  it("13. mergeWatchedEpisodesForCloud: không bị short-circuit bởi mảng rỗng [] truthy khi đồng bộ lên Cloud", () => {
    const slug = "conan-cloud-merge";
    markEpisodeAsWatched(slug, "tap-1");
    markEpisodeAsWatched(slug, "tap-2");

    const merged = mergeWatchedEpisodesForCloud({
      slug,
      title: "Conan",
      poster: "/conan.jpg",
      updatedAt: Date.now(),
      watchedEpisodes: [], // truthy empty array từ sync cũ
    });

    assert.deepEqual(merged.sort(), ["tap-1", "tap-2"]);
  });

  it("14. formatEpisodeName & isFullEpisodeLabel: chuẩn hóa 'Tập FULL', 'Tập Full', 'FULL', 'Full' về đồng nhất 'Bản Full'", async () => {
    const { formatEpisodeName, isFullEpisodeLabel } = await import("@/lib/formatEpisode");
    for (const variant of ["Full", "FULL", "Tập FULL", "Tập Full", "Bản Full", "Bản FULL"]) {
      assert.equal(isFullEpisodeLabel(variant), true, `${variant} phải nhận diện là bản Full`);
      assert.equal(formatEpisodeName(variant), "Bản Full", `${variant} phải hiển thị 'Bản Full'`);
    }
    assert.equal(isFullEpisodeLabel("Tập 01"), false);
    assert.equal(formatEpisodeName("01"), "Tập 01");
    assert.equal(formatEpisodeName("Tập 72"), "Tập 72");
  });

  it("15. ContinueWatching filtering: chặn phim mới mở < 10s và giữ phim bộ còn tập tiếp theo dù tập hiện tại >= 95%", () => {
    assert.equal(MIN_CONTINUE_WATCHING_PROGRESS_SECONDS, 10);

    // 1. Mới mở trang xem 0s hoặc 5s -> chưa hiện ở Tiếp tục xem
    assert.equal(
      isContinueWatchingItem({
        slug: "zero-sec-movie",
        title: "Mới Mở",
        poster: "/p.jpg",
        updatedAt: Date.now(),
      }),
      false,
    );
    assert.equal(
      isContinueWatchingItem({
        slug: "five-sec-movie",
        title: "Xem 5s",
        poster: "/p.jpg",
        progressSeconds: 5,
        durationSeconds: 3600,
        updatedAt: Date.now(),
      }),
      false,
    );

    // 2. Phim bộ xem hết Tập 1 (100%) nhưng còn Tập 2 -> vẫn giữ lại trong Tiếp tục xem
    assert.equal(
      isContinueWatchingItem({
        slug: "series-next-ep",
        title: "Phim Bộ",
        poster: "/s.jpg",
        episodeSlug: "tap-1",
        episodeName: "Tập 1",
        nextEpisodeSlug: "tap-2",
        nextEpisodeName: "Tập 2",
        progressSeconds: 2400,
        durationSeconds: 2400,
        updatedAt: Date.now(),
      }),
      true,
    );

    // 3. Phim bộ xem hết tập cuối (không có nextEpisodeSlug) -> ẩn khỏi Tiếp tục xem
    assert.equal(
      isContinueWatchingItem({
        slug: "series-last-ep",
        title: "Phim Bộ Tập Cuối",
        poster: "/s2.jpg",
        episodeSlug: "tap-20",
        episodeName: "Tập 20",
        progressSeconds: 2400,
        durationSeconds: 2400,
        updatedAt: Date.now(),
      }),
      false,
    );
  });

  it("16. Guest watch history merge: giữ và hợp nhất các phim khách vừa xem khi khách chủ động đăng nhập", () => {
    saveWatchHistory({
      slug: "guest-watched-1",
      title: "Phim Khách Xem",
      poster: "/g1.jpg",
      progressSeconds: 320,
      durationSeconds: 1800,
      updatedAt: 5000,
    });

    const guestOwned = getGuestOwnedWatchHistoryItems();
    assert.equal(guestOwned.length, 1);
    assert.equal(guestOwned[0].slug, "guest-watched-1");

    const { merged, itemsToUpload } = mergeGuestWatchHistoryWithCloud(
      [
        {
          slug: "cloud-old-1",
          title: "Phim Cloud",
          poster: "/c1.jpg",
          progressSeconds: 500,
          durationSeconds: 2000,
          updatedAt: 3000,
        },
      ],
      guestOwned,
    );

    assert.equal(merged.length, 2);
    assert.equal(merged[0].slug, "guest-watched-1");
    assert.equal(itemsToUpload.length, 1);
    assert.equal(itemsToUpload[0].slug, "guest-watched-1");
  });

  it("17. Series đang theo dõi (ví dụ Tập 77 ở 0s hoặc có watchedEpisodes sau sync): vẫn giữ trên Tiếp tục xem", () => {
    // 1. Tập 77 ở 0s (dù Cloud chưa trả về watchedEpisodes) vẫn hiện để nhắc xem tiếp
    assert.equal(
      isContinueWatchingItem({
        slug: "tham-tu-lung-danh-conan",
        title: "Thám Tử Lừng Danh Conan",
        poster: "/conan.jpg",
        episodeSlug: "tap-77",
        episodeName: "Tập 77",
        progressSeconds: 0,
        updatedAt: Date.now(),
      }),
      true,
    );

    // 2. Tập 01 ở 0s và chưa có tập nào đã xem -> chưa hiện ở Tiếp tục xem
    assert.equal(
      isContinueWatchingItem({
        slug: "new-series-ep1",
        title: "Phim Bộ Mới",
        poster: "/s.jpg",
        episodeSlug: "tap-01",
        episodeName: "Tập 01",
        progressSeconds: 0,
        updatedAt: Date.now(),
      }),
      false,
    );

    // 3. Phim lẻ bản Full/1080p ở 0s -> không nhận nhầm là tập >= 2
    assert.equal(
      isContinueWatchingItem({
        slug: "single-1080p",
        title: "Phim Lẻ 1080p",
        poster: "/m.jpg",
        episodeSlug: "full-1080p",
        episodeName: "Full",
        progressSeconds: 0,
        updatedAt: Date.now(),
      }),
      false,
    );

    // 4. setWatchHistoryFromSync bảo toàn watchedEpisodes từ local/episodeTracker khi Cloud trả về []
    markEpisodeAsWatched("series-sync-keep", "tap-1");
    setWatchHistoryFromSync([
      {
        slug: "series-sync-keep",
        title: "Phim Bộ Sync",
        poster: "/sync.jpg",
        episodeSlug: "tap-1",
        episodeName: "Tập 1",
        progressSeconds: 0,
        watchedEpisodes: [],
        updatedAt: Date.now(),
      },
    ]);
    const synced = getWatchHistory();
    assert.deepEqual(synced[0].watchedEpisodes, ["tap-1"]);
    assert.equal(isContinueWatchingItem(synced[0]), true);
  });

  it("18. Tập đã hoàn thành không bị mất isCompleted khi mở xem lại từ đầu & đồng bộ tiến độ giữa các server", () => {
    const slug = "tham-tu-lung-danh-conan";

    // 1. Xem hoàn tất Tập 77 (>= 90% của 1455s)
    saveWatchProgress(slug, 1400, 1455, "tap-77", { episodeName: "Tập 77" });
    const afterComplete = getAllEpisodeProgress();
    assert.equal(afterComplete[slug]["tap-77"]?.isCompleted, true);

    // 2. Mở xem lại Tập 77 ở 15s -> isCompleted phải giữ nguyên true, không bị giáng cấp thành false
    saveWatchProgress(slug, 15, 1455, "tap-77", { episodeName: "Tập 77" });
    const afterReopen = getAllEpisodeProgress();
    assert.equal(afterReopen[slug]["tap-77"]?.isCompleted, true);

    // 3. Đang xem Tập 79 ở server Lồng Tiếng ("tap-79") rồi chuyển sang server Thuyết Minh ("79-thuyet-minh")
    saveWatchProgress(slug, 600, 1455, "tap-79", { episodeName: "Tập 79" });
    assert.equal(getEpisodeProgress(slug, "79-thuyet-minh"), 600);
    assert.equal(getWatchProgress(slug, "79-thuyet-minh"), 600);

    // 4. Khi có tiến độ mới hơn trên server khác, findEpisodeProgressEntry chọn bản ghi có updatedAt mới nhất
    const customMap = {
      "tap-79": { progressSeconds: 200, durationSeconds: 1455, updatedAt: 1000, episodeName: "Tập 79" },
      "79-thuyet-minh": { progressSeconds: 850, durationSeconds: 1455, updatedAt: 2000, episodeName: "Tập 79" },
    };
    assert.equal(findEpisodeProgressEntry(customMap, "tap-79", "Tập 79")?.progressSeconds, 850);

    // 5. Cloud sync có watchedEpisodes chứa "tap-77" vẫn bảo toàn isCompleted = true
    setWatchHistoryFromSync([
      {
        slug,
        title: "Thám Tử Lừng Danh Conan",
        poster: "/conan.jpg",
        episodeSlug: "tap-77",
        episodeName: "Tập 77",
        progressSeconds: 15,
        durationSeconds: 1455,
        watchedEpisodes: ["tap-77"],
        updatedAt: Date.now() + 5000,
      },
    ]);
    assert.equal(getAllEpisodeProgress()[slug]["tap-77"]?.isCompleted, true);
  });

  it("19. getWatchHistory trả về cùng tham chiếu ổn định giữa các lần gọi liên tiếp cho useSyncExternalStore", () => {
    invalidateMemoryWatchHistory();
    const emptyA = getWatchHistory();
    const emptyB = getWatchHistory();
    assert.strictEqual(emptyA, emptyB, "Empty history calls must share stable reference");

    saveWatchHistory({
      slug: "phim-on-dinh",
      title: "Phim Ổn Định",
      poster: "/poster.jpg",
      progressSeconds: 120,
      durationSeconds: 3600,
    });
    invalidateMemoryWatchHistory();
    const filledA = getWatchHistory();
    const filledB = getWatchHistory();
    assert.strictEqual(filledA, filledB, "Cold-read followed by warm-read must return identical array reference");
  });
});
