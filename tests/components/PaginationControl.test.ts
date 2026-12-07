import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { buildPaginationPageUrl } from "@/components/ui/PaginationControl";
import { proxy } from "@/proxy";
import { enrichMovieListPosters } from "@/services/movies/posterEnrichment";

describe("Pagination URL & Proxy Redirect & Browse Poster Optimization", () => {
  it("1. buildPaginationPageUrl luôn giữ đúng pathname hiện tại và fallback an toàn sang /browse", () => {
    assert.equal(buildPaginationPageUrl("/browse", "", 2), "/browse?page=2");
    assert.equal(
      buildPaginationPageUrl("/browse", "type=phim-bo&sort=views", 3),
      "/browse?type=phim-bo&sort=views&page=3",
    );
    assert.equal(buildPaginationPageUrl(null, "", 2), "/browse?page=2");
    assert.equal(
      buildPaginationPageUrl("/dien-vien/123-abc", "page=1", 4),
      "/dien-vien/123-abc?page=4",
    );
  });

  it("2. proxy chuyển hướng 307 khi truy cập /?page=2 về /browse?page=2", () => {
    const req = new NextRequest("https://nanaflix.asia/?page=2", {
      headers: {
        "user-agent": "Mozilla/5.0",
        "x-nanaflix-edge-secret": process.env.EDGE_ORIGIN_SECRET || "",
      },
    });
    const res = proxy(req);
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), "https://nanaflix.asia/browse?page=2");
  });

  it("3. enrichMovieListPosters với upgradeThumbUrls=false không gọi mạng tìm TMDb khi poster_url đã chuẩn TMDB", async () => {
    const origFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls++;
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    try {
      const items = [
        {
          slug: "test-fast-movie-opt",
          name: "Test Fast Movie",
          poster_url: "https://image.tmdb.org/t/p/w500/fast-poster.jpg",
          thumb_url: "https://phimimg.com/upload/vod/slow-thumb.jpg",
        },
      ];
      await enrichMovieListPosters(items, {
        budgetMs: 650,
        stripProxyUrls: true,
        upgradeThumbUrls: false,
      });
      assert.equal(fetchCalls, 0);
      assert.equal(items[0].poster_url, "https://image.tmdb.org/t/p/w500/fast-poster.jpg");
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
