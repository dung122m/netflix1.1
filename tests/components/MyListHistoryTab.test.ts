import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filterAndPaginateHistory } from "@/components/my-list/myListFormatters";
import type { WatchHistoryItem } from "@/lib/watchHistory";

function makeItem(index: number, overrides: Partial<WatchHistoryItem> = {}): WatchHistoryItem {
  return {
    slug: `phim-${index}`,
    title: `Phim Số ${index}`,
    origin_name: `Movie ${index}`,
    poster: `/poster-${index}.jpg`,
    updatedAt: index * 1000,
    ...overrides,
  };
}

describe("filterAndPaginateHistory", () => {
  it("sorts newest first by default and paginates into 24-item pages", () => {
    const history = Array.from({ length: 55 }, (_, i) => makeItem(i + 1));

    const page1 = filterAndPaginateHistory(history, {
      query: "",
      sortOrder: "recent",
      currentPage: 1,
      pageSize: 24,
    });

    assert.equal(page1.totalFiltered, 55);
    assert.equal(page1.totalPages, 3);
    assert.equal(page1.currentPage, 1);
    assert.equal(page1.items.length, 24);
    assert.equal(page1.items[0].slug, "phim-55");
    assert.equal(page1.items[23].slug, "phim-32");
    assert.deepEqual(page1.pages, [1, 2, 3]);

    const page3 = filterAndPaginateHistory(history, {
      query: "",
      sortOrder: "recent",
      currentPage: 3,
      pageSize: 24,
    });
    assert.equal(page3.items.length, 7);
    assert.equal(page3.items[0].slug, "phim-7");
    assert.equal(page3.items[6].slug, "phim-1");
  });

  it("puts earliest watched movies on page 1 when sortOrder is oldest", () => {
    const history = Array.from({ length: 55 }, (_, i) => makeItem(i + 1));

    const oldestPage1 = filterAndPaginateHistory(history, {
      query: "",
      sortOrder: "oldest",
      currentPage: 1,
      pageSize: 24,
    });

    assert.equal(oldestPage1.items.length, 24);
    assert.equal(oldestPage1.items[0].slug, "phim-1");
    assert.equal(oldestPage1.items[23].slug, "phim-24");
  });

  it("filters by accented or unaccented Vietnamese title and origin_name", () => {
    const history = [
      makeItem(1, { title: "Cảm Ơn Người Đã Thức Cùng Tôi", origin_name: "Thank You" }),
      makeItem(2, { title: "Cá Voi Nuốt Chửng", origin_name: "Whale" }),
      makeItem(3, { title: "Con Đường Trở Thành Chiến Binh", origin_name: "Way of the Warrior Kid" }),
    ];

    const byUnaccented = filterAndPaginateHistory(history, {
      query: "cam on nguoi",
      sortOrder: "recent",
      currentPage: 1,
      pageSize: 24,
    });
    assert.equal(byUnaccented.totalFiltered, 1);
    assert.equal(byUnaccented.items[0].slug, "phim-1");

    const byOrigin = filterAndPaginateHistory(history, {
      query: "warrior kid",
      sortOrder: "recent",
      currentPage: 1,
      pageSize: 24,
    });
    assert.equal(byOrigin.totalFiltered, 1);
    assert.equal(byOrigin.items[0].slug, "phim-3");
  });

  it("clamps currentPage safely if items are deleted and totalPages shrinks", () => {
    const history = Array.from({ length: 24 }, (_, i) => makeItem(i + 1));

    const clamped = filterAndPaginateHistory(history, {
      query: "",
      sortOrder: "recent",
      currentPage: 5,
      pageSize: 24,
    });

    assert.equal(clamped.totalPages, 1);
    assert.equal(clamped.currentPage, 1);
    assert.equal(clamped.items.length, 24);
  });
});
