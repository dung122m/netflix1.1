import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isCorruptedTmdbId,
  isTmdbPayloadMatchingMovie,
  sanitizeMovieAltNames,
} from "@/services/tmdb/tmdbSanityGuard";
import { getTmdbMediaImagesById, getTmdbMovieCredits, searchTmdbPosterByTitle, resolveTmdbIdFromImdbId } from "@/services/tmdbService";
import { buildMovieDetailPageData, resolveTmdbFallbackMedia } from "@/services/movies/detailPageData";
import {
  clearTmdbSingleMatchCache,
  extractCandidateSeason,
  isSeasonConsistentWithCredit,
  matchTmdbMoviesWithSources,
} from "@/services/tmdb/movieMatcher";
import { getTmdbPersonDetail, searchTmdbPerson } from "@/services/tmdb/personService";

describe("TMDb Sanity Guard & Anti-Corruption Suite", () => {
  describe("1. isCorruptedTmdbId Detection", () => {
    it("Rejects corrupted / invalid TMDb ID values structurally without hardcoding", () => {
      assert.strictEqual(isCorruptedTmdbId(null), true);
      assert.strictEqual(isCorruptedTmdbId(undefined), true);
      assert.strictEqual(isCorruptedTmdbId(""), true);
      assert.strictEqual(isCorruptedTmdbId("   "), true);
      assert.strictEqual(isCorruptedTmdbId("0"), true);
      assert.strictEqual(isCorruptedTmdbId("null"), true);
      assert.strictEqual(isCorruptedTmdbId("undefined"), true);
      assert.strictEqual(isCorruptedTmdbId("abc"), true);
      assert.strictEqual(isCorruptedTmdbId("tt10078772"), true);
      assert.strictEqual(isCorruptedTmdbId("-50"), true);
    });

    it("Accepts valid numeric TMDb ID format", () => {
      assert.strictEqual(isCorruptedTmdbId("1126166"), false);
      assert.strictEqual(isCorruptedTmdbId("893030"), false);
      assert.strictEqual(isCorruptedTmdbId("272846"), false);
      assert.strictEqual(isCorruptedTmdbId(1126166), false);
    });
  });

  describe("2. isTmdbPayloadMatchingMovie Cross-Validation", () => {
    it("Rejects payload when release year differs by > 2 years and titles do not match", () => {
      const movie = { name: "Cánh Đồng Hoang", year: 1979, slug: "canh-dong-hoang" };
      const bogusTmdbPayload = {
        id: 1126166,
        title: "Cuộc Đào Tẩu Trên Không",
        original_title: "Flight Risk",
        release_date: "2025-01-22",
      };

      assert.strictEqual(isTmdbPayloadMatchingMovie(bogusTmdbPayload, movie), false);
    });

    it("Rejects payload when titles are completely mismatched even if year is the same", () => {
      const binhMinhDo = { name: "Bình Minh Đỏ", year: 2022, slug: "binh-minh-do-2022" };
      const nhungDuaTreTmdb = {
        id: 893030,
        title: "Những Đứa Trẻ Trong Sương",
        original_title: "Children of the Mist",
        release_date: "2022-09-08",
      };

      assert.strictEqual(isTmdbPayloadMatchingMovie(nhungDuaTreTmdb, binhMinhDo), false);
    });

    it("Rejects foreign candidate (Hamlet) from matching Vietnamese movie (Xóm Nhỏ) despite origin_name translation", () => {
      const xomNho = {
        name: "Xóm Nhỏ",
        origin_name: "Hamlet",
        year: 2026,
        country: "Việt Nam",
        slug: "xom-nho",
      };
      const foreignHamlet = {
        id: 843342,
        title: "Hamlet",
        original_title: "Hamlet",
        release_date: "2026-02-06",
      };

      assert.strictEqual(isTmdbPayloadMatchingMovie(foreignHamlet, xomNho), false);

      // Xác minh tuyệt đối an toàn ngay cả khi danh sách phim thiếu trường country (undefined)
      const xomNhoNoCountry = {
        name: "Xóm Nhỏ",
        origin_name: "Hamlet",
        year: 2026,
        slug: "xom-nho",
      };
      assert.strictEqual(isTmdbPayloadMatchingMovie(foreignHamlet, xomNhoNoCountry), false);
    });

    it("Accepts authentic Vietnamese candidate (Xóm nhỏ) matching Vietnamese movie even with missing air date and missing country", () => {
      const xomNho = {
        name: "Xóm Nhỏ",
        origin_name: "Hamlet",
        year: 2026,
        slug: "xom-nho",
      };
      const authenticXomNhoTmdb = {
        id: 339621,
        title: "Xóm nhỏ",
        original_title: "Xóm nhỏ",
        first_air_date: "",
      };

      assert.strictEqual(isTmdbPayloadMatchingMovie(authenticXomNhoTmdb, xomNho), true);
    });

    it("Accepts payload when title matches even if year is close", () => {
      const movie = { name: "Cánh Đồng Hoang", origin_name: "The Wild Field", year: 1979 };
      const realTmdbPayload = {
        id: 272846,
        title: "Cánh Đồng Hoang",
        original_title: "Cánh đồng hoang",
        release_date: "1979-04-30",
      };

      assert.strictEqual(isTmdbPayloadMatchingMovie(realTmdbPayload, movie), true);
    });

    it("Accepts foreign movies with Vietnamese translated titles matching international TMDb entries", () => {
      // 1. Colossal (Cô Gái Và Gã Khổng Lồ)
      const colossal = {
        name: "Cô Gái Và Gã Khổng Lồ",
        origin_name: "Colossal",
        year: 2017,
        country: "Âu Mỹ",
        slug: "co-gai-va-ga-khong-lo",
      };
      const tmdbColossal = {
        id: 339967,
        title: "Colossal",
        original_title: "Colossal",
        release_date: "2017-04-06",
      };
      assert.strictEqual(isTmdbPayloadMatchingMovie(tmdbColossal, colossal), true);

      // 2. High Heat (Tức Giận Tột Cùng)
      const highHeat = {
        name: "Tức Giận Tột Cùng",
        origin_name: "High Heat",
        year: 2022,
        country: "Âu Mỹ",
        slug: "tuc-gian-tot-cung",
      };
      const tmdbHighHeat = {
        id: 1015963,
        title: "High Heat",
        original_title: "High Heat",
        release_date: "2022-12-16",
      };
      assert.strictEqual(isTmdbPayloadMatchingMovie(tmdbHighHeat, highHeat), true);

      // 3. Hoppers (Hoppers: Cú Nhảy Kỳ Diệu)
      const hoppers = {
        name: "Hoppers: Cú Nhảy Kỳ Diệu",
        origin_name: "Hoppers",
        year: 2026,
        slug: "hoppers-cu-nhay-ky-dieu",
      };
      const tmdbHoppers = {
        id: 111111,
        title: "Hoppers",
        original_title: "Hoppers",
        release_date: "2026-03-06",
      };
      assert.strictEqual(isTmdbPayloadMatchingMovie(tmdbHoppers, hoppers), true);

      // 4. Ngoại phim rõ quốc gia có 2 bản dịch tiếng Việt khác nhau nhưng cùng năm & tmdbId chuẩn
      // (vd: "Đảo Hỏa Tuyến" vs TMDb "Ngòi Nổ" cùng năm 2007 cho Flash Point)
      const daoHoaTuyen = {
        name: "Đảo Hỏa Tuyến",
        origin_name: "Flash Point",
        year: 2007,
        country: "Hồng Kông",
        slug: "dao-hoa-tuyen",
      };
      const tmdbFlashPoint = {
        id: 35854,
        title: "Ngòi Nổ",
        original_title: "導火線",
        release_date: "2007-07-26",
      };
      assert.strictEqual(isTmdbPayloadMatchingMovie(tmdbFlashPoint, daoHoaTuyen), true);
    });

    it("Accepts legitimate title variations (sequel numbers, roman numerals, vowel variants) within same year", () => {
      // 1. Lật Mặt 5: 48h vs Lật Mặt: 48H
      const latMat5 = { name: "Lật Mặt 5: 48h", year: 2021 };
      const tmdbLatMat = { title: "Lật Mặt: 48H", release_date: "2021-04-16" };
      assert.strictEqual(isTmdbPayloadMatchingMovie(tmdbLatMat, latMat5), true);

      // 2. Vô Gian Đạo 3 vs Vô Gian Đạo III
      const voGianDao3 = { name: "Vô Gian Đạo 3", year: 2003 };
      const tmdbVoGianDao = { title: "Vô Gian Đạo III", release_date: "2003-12-12" };
      assert.strictEqual(isTmdbPayloadMatchingMovie(tmdbVoGianDao, voGianDao3), true);

      // 3. Tiên Kiếm Kỳ Hiệp 3 vs Tiên Kiếm Kì Hiệp 3
      const tienKiem = { name: "Tiên Kiếm Kỳ Hiệp 3", year: 2009 };
      const tmdbTienKiem = { title: "Tiên Kiếm Kì Hiệp 3", release_date: "2009-06-28" };
      assert.strictEqual(isTmdbPayloadMatchingMovie(tmdbTienKiem, tienKiem), true);
    });
  });

  describe("3. sanitizeMovieAltNames", () => {
    it("Strips Flight Risk polluted names from Vietnamese movies", () => {
      const movie = {
        name: "Cánh Đồng Hoang",
        origin_name: "The Wild Field",
        year: 1979,
        country: "Việt Nam",
      };
      const rawAlt = ["插翅难飞", "Vol à Haut Risque", "Flight Risk", "The Wild Field"];
      const cleaned = sanitizeMovieAltNames(rawAlt, movie);

      assert.deepStrictEqual(cleaned, ["The Wild Field"]);
    });

    it("Preserves Flight Risk names for the actual Flight Risk movie", () => {
      const movie = { name: "Cuộc Đào Tẩu Trên Không", origin_name: "Flight Risk" };
      const rawAlt = ["Vol à Haut Risque", "Flight Risk"];
      const cleaned = sanitizeMovieAltNames(rawAlt, movie);

      assert.deepStrictEqual(cleaned, ["Vol à Haut Risque", "Flight Risk"]);
    });
  });

  describe("4. End-to-End Image & Cast Safeguards", () => {
    it("getTmdbMediaImagesById returns null when corrupted ID is passed with expected movie", async () => {
      const movie = { name: "Cánh Đồng Hoang", year: 1979, slug: "canh-dong-hoang" };
      const res = await getTmdbMediaImagesById("1126166", "movie", undefined, movie);

      assert.strictEqual(res.posterUrl, null);
      assert.strictEqual(res.backdropUrl, null);
    });

    it("getTmdbMovieCredits returns empty array when corrupted ID is passed with expected movie", async () => {
      const movie = { name: "Cánh Đồng Hoang", year: 1979, slug: "canh-dong-hoang" };
      const credits = await getTmdbMovieCredits("1126166", "movie", movie);

      assert.deepStrictEqual(credits, []);
    });

    it("buildMovieDetailPageData for canh-dong-hoang eliminates Mark Wahlberg and uses authentic data", async () => {
      const pageData = await buildMovieDetailPageData("canh-dong-hoang", {});
      assert.ok(pageData, "Page data must exist");

      // Verify that alternative names do NOT contain Flight Risk
      assert.strictEqual(
        pageData.altNames.some((n) => n.toLowerCase().includes("flight risk")),
        false,
        "altNames must not contain Flight Risk"
      );

      // Verify that actorList contains the authentic Vietnamese actors
      assert.ok(
        pageData.actorList.includes("Lâm Tới") || pageData.actorList.some((a) => a.includes("Lâm Tới")),
        "actorList must contain Lâm Tới"
      );

      // Verify tmdbId is NOT 1126166
      assert.notStrictEqual(String(pageData.tmdbId), "1126166", "tmdbId must not be 1126166");
    });

    it("searchTmdbPosterByTitle for Xóm Nhỏ matches authentic Vietnamese TMDb record and never matches Hamlet", async () => {
      const res = await searchTmdbPosterByTitle("Xóm Nhỏ", 2026, "tv", undefined, "VN");
      assert.ok(res, "Result must exist");
      assert.strictEqual(
        res.posterUrl?.includes("7azHIOSrxo0VC5wYiwtGOnVehsH"),
        false,
        "Must NOT match Riz Ahmed's Hamlet"
      );
      assert.ok(
        res.posterUrl?.includes("bA5NTUg4c1G7xi256yzBcQJaHgD"),
        "Must match authentic Xóm Nhỏ poster (bA5NTUg4c1G7xi256yzBcQJaHgD)"
      );
    });
  });

  describe("5. Actor Filmography Multi-Season Cast Safeguards", () => {
    it("extractCandidateSeason & isSeasonConsistentWithCredit validate season/part consistency", () => {
      const genericCredit = {
        title: "Chó Săn Công Lý",
        original_title: "사냥개들",
      };
      const season2Credit = {
        title: "Chó Săn Công Lý (Phần 2)",
        original_title: "사냥개들",
      };
      const season1 = {
        slug: "series-s1",
        name: "Chó Săn Công Lý (Phần 1)",
        year: 2023,
        tmdb: { id: "127529", season: 1 },
      };
      const season2 = {
        slug: "series-s2",
        name: "Chó Săn Công Lý (Phần 2)",
        year: 2026,
        tmdb: { id: "127529", season: 2 },
      };

      assert.strictEqual(extractCandidateSeason(season1), 1);
      assert.strictEqual(extractCandidateSeason(season2), 2);
      assert.strictEqual(isSeasonConsistentWithCredit(season1, genericCredit), true);
      assert.strictEqual(isSeasonConsistentWithCredit(season2, genericCredit), true);
      assert.strictEqual(isSeasonConsistentWithCredit(season1, season2Credit), false);
      assert.strictEqual(isSeasonConsistentWithCredit(season2, season2Credit), true);
    });

    it("matchTmdbMoviesWithSources filters multi-season TV series per actor via TMDb season cast without cache cross-contamination", async () => {
      clearTmdbSingleMatchCache();
      const originalFetch = globalThis.fetch;
      try {
        // Use synthetic TV ID 99127529 so Redis/TMDb never intersects live keys in CI
        globalThis.fetch = (async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes("/tv/99127529/season/1/aggregate_credits")) {
            return new Response(
              JSON.stringify({
                cast: [
                  { id: 144591, name: "Kim Sae-ron" },
                  { id: 1845057, name: "Woo Do-hwan" },
                ],
                crew: [],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          if (url.includes("/tv/99127529/season/2/aggregate_credits")) {
            return new Response(
              JSON.stringify({
                cast: [
                  { id: 112013, name: "Rain" },
                  { id: 1845057, name: "Woo Do-hwan" },
                ],
                crew: [],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }

          return new Response(
            JSON.stringify({
              status: "success",
              data: {
                items: [
                  {
                    _id: "s2",
                    slug: "cho-san-cong-ly-phan-2",
                    name: "Chó Săn Công Lý (Phần 2)",
                    origin_name: "Bloodhounds (Season 2)",
                    year: 2026,
                    poster_url: "https://image.tmdb.org/t/p/w500/p2.jpg",
                    tmdb: { id: "99127529", type: "tv", season: 2 },
                  },
                  {
                    _id: "s1",
                    slug: "cho-san-cong-ly",
                    name: "Chó Săn Công Lý",
                    origin_name: "Bloodhounds",
                    year: 2023,
                    poster_url: "https://image.tmdb.org/t/p/w500/p1.jpg",
                    tmdb: { id: "99127529", type: "tv" },
                  },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }) as typeof fetch;

        const baseCredit = {
          id: 99127529,
          title: "Chó Săn Công Lý",
          original_title: "사냥개들",
          english_title: "Bloodhounds",
          release_date: "2023-06-09",
          media_type: "tv",
          popularity: 50,
        };

        // 1. Diễn viên chỉ đóng Phần 1 (vd: Kim Sae-ron) -> chỉ lấy Phần 1 (2023)
        const s1OnlyActorMovies = await matchTmdbMoviesWithSources(
          [{ ...baseCredit, first_credit_air_date: "2023-06-09" }],
          10,
          4,
          { isActorFilmography: true, actorPersonId: 144591 }
        );
        assert.deepStrictEqual(
          s1OnlyActorMovies.map((m) => m.slug),
          ["cho-san-cong-ly"]
        );

        // 2. Diễn viên khác chỉ gia nhập Phần 2 (vd: Rain, vẫn tái sử dụng L1 cache series) -> chỉ lấy Phần 2 (2026)
        const s2OnlyActorMovies = await matchTmdbMoviesWithSources(
          [{ ...baseCredit, first_credit_air_date: "2026-04-03" }],
          10,
          4,
          { isActorFilmography: true, actorPersonId: 112013 }
        );
        assert.deepStrictEqual(
          s2OnlyActorMovies.map((m) => m.slug),
          ["cho-san-cong-ly-phan-2"]
        );

        // 3. Diễn viên đóng cả 2 mùa (vd: Woo Do-hwan) -> lấy đủ cả 2 mùa
        const bothSeasonsMovies = await matchTmdbMoviesWithSources(
          [{ ...baseCredit, first_credit_air_date: "2023-06-09" }],
          10,
          4,
          { isActorFilmography: true, actorPersonId: 1845057 }
        );
        assert.deepStrictEqual(
          bothSeasonsMovies.map((m) => m.slug).sort(),
          ["cho-san-cong-ly", "cho-san-cong-ly-phan-2"]
        );
      } finally {
        clearTmdbSingleMatchCache();
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe("6. Actor Person Search & Detail Multilingual Normalization", () => {
    it("searchTmdbPerson merges vi-VN & en-US results and prefers ordered prefix match with Latin name over Hangul", async () => {
      const originalFetch = globalThis.fetch;
      try {
        globalThis.fetch = (async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes("/search/person")) {
            if (url.includes("language=vi-VN")) {
              return new Response(
                JSON.stringify({
                  results: [
                    {
                      id: 999111222,
                      name: "Sang-eun Han",
                      original_name: "Sang-eun Han",
                      known_for_department: "Acting",
                      popularity: 0.2,
                      profile_path: "/other.jpg",
                    },
                  ],
                }),
                { status: 200, headers: { "Content-Type": "application/json" } }
              );
            }
            return new Response(
              JSON.stringify({
                results: [
                  {
                    id: 999111223,
                    name: "Han Min-woo",
                    original_name: "한민우",
                    known_for_department: "Acting",
                    popularity: 4.5,
                    profile_path: "/han.jpg",
                  },
                ],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          if (url.includes("/person/999111223")) {
            if (url.includes("language=vi-VN")) {
              return new Response(
                JSON.stringify({
                  id: 999111223,
                  name: "한민우",
                  known_for_department: "Acting",
                  popularity: 4.5,
                  profile_path: "/han.jpg",
                  also_known_as: ["Lee Min", "Han Min-woo"],
                }),
                { status: 200, headers: { "Content-Type": "application/json" } }
              );
            }
            return new Response(
              JSON.stringify({
                id: 999111223,
                name: "Han Min-woo",
                known_for_department: "Acting",
                popularity: 4.5,
                profile_path: "/han.jpg",
                also_known_as: ["한민우"],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(JSON.stringify({}), { status: 404 });
        }) as typeof fetch;

        const found = await searchTmdbPerson("han min");
        assert.ok(found, "Expected actor match from merged en-US + vi-VN search");
        assert.strictEqual(found.id, 999111223);
        assert.strictEqual(found.name, "Han Min-woo");

        const detail = await getTmdbPersonDetail(999111223);
        assert.ok(detail, "Expected person detail");
        assert.strictEqual(detail.name, "Han Min-woo");
        assert.strictEqual(detail.english_name, "Han Min-woo");
        assert.strictEqual(detail.original_name, "한민우");
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
    it("Rejects Vietnamese false-homonym poster match (Người Nối Dõi vs Người Dơi)", async () => {
      const nguoiDoi = { name: "Người Dơi", origin_name: "Batman", year: 1989, country: "Âu Mỹ" };
      const nguoiNoiDoi = {
        title: "Người Nối Dõi",
        original_title: "Người Nối Dõi",
        release_date: "1998-01-01",
      };
      assert.strictEqual(isTmdbPayloadMatchingMovie(nguoiNoiDoi, nguoiDoi), false);

      const posterRes = await searchTmdbPosterByTitle("Người Dơi", 1989, "movie", undefined, "VN");
      assert.notStrictEqual(
        posterRes.posterUrl?.split("/").pop(),
        "1mN1YMkHb7y5doi3sxU6OoEjZ41.jpg",
        "Must never match Vietnamese movie Người Nối Dõi poster for Người Dơi"
      );
    });

    it("Resolves direct KKPhim /tmdb/{type}/{id} match and converts imdb.id tt... via TMDB /find", async () => {
      clearTmdbSingleMatchCache();
      const matched = await matchTmdbMoviesWithSources(
        [
          {
            id: 13483,
            imdb_id: "tt0211933",
            title: "Awake",
            original_title: "Awake",
            release_date: "2007-11-30",
            media_type: "movie",
            popularity: 20,
          },
        ],
        5,
        3
      );
      assert.ok(matched.some((m) => m.slug === "awake-2007" && m.matchBy === "tmdb_id"));

      const resolved = await resolveTmdbIdFromImdbId("tt0211933", "movie");
      assert.strictEqual(resolved?.id, "13483");
      assert.strictEqual(resolved?.type, "movie");

      const movieOnlyImdb = {
        slug: "awake-2007",
        name: "Awake",
        origin_name: "Awake",
        year: 2007,
        imdb: { id: "tt0211933" },
      };
      const fallback = await resolveTmdbFallbackMedia(movieOnlyImdb);
      assert.strictEqual(fallback.tmdbId, "13483");
      assert.ok(fallback.effectivePosterUrl.includes("image.tmdb.org"));
    });
  });
});
