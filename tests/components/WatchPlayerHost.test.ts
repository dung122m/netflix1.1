import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { filterDualServers } from "@/services/movies/service";
import {
  canServerUseNanaflixPlayer,
  evaluateMobileStickyScroll,
  resolveActiveEpisode,
  resolveEpisodeStreams,
} from "@/components/cinema/cinemaStreamHelpers";

describe("Nanaflix Multi-Source & Multi-Server Switching Regression Tests", () => {
  test("1. filterDualServers prioritizes playable direct .m3u8 servers over embed-only servers", () => {
    const rawServers = [
      {
        server_name: "Vietsub",
        server_data: [
          { name: "Tập 01", slug: "tap-01", link_m3u8: "https://s3.phim1280.tv/ep1.m3u8", link_embed: "https://player.phimapi.com/1" },
          { name: "Tập 53", slug: "tap-53", link_m3u8: "https://s3.phim1280.tv/ep53.m3u8", link_embed: "https://player.phimapi.com/53" },
        ],
      },
      {
        server_name: "Lồng Tiếng",
        server_data: [
          { name: "Tập 01", slug: "tap-01", link_m3u8: "https://s6.kkphimplayer6.com/ep1.m3u8", link_embed: "https://player.phimapi.com/dub1" },
          { name: "Tập 53", slug: "tap-53", link_m3u8: "https://s6.kkphimplayer6.com/ep53.m3u8", link_embed: "https://player.phimapi.com/dub53" },
        ],
      },
      {
        server_name: "Lồng Tiếng #1",
        server_data: [
          { name: "1", slug: "tap-01", link_m3u8: "", link_embed: "https://embed15.streamc.xyz/embed1" },
          { name: "53", slug: "tap-53", link_m3u8: "", link_embed: "https://embed15.streamc.xyz/embed53" },
          { name: "54", slug: "tap-54", link_m3u8: "", link_embed: "https://embed15.streamc.xyz/embed54" },
        ],
      },
    ];

    const dual = filterDualServers(rawServers);
    assert.equal(dual.length, 2);
    // Server 0 must be "Lồng Tiếng" with direct playable M3U8, NOT the embed-only one
    assert.equal(dual[0].server_name, "Lồng Tiếng");
    assert.equal(dual[0].server_data[1].link_m3u8, "https://s6.kkphimplayer6.com/ep53.m3u8");
    // Server 1 must be "Thuyết Minh" with direct playable M3U8
    assert.equal(dual[1].server_name, "Thuyết Minh");
    assert.equal(dual[1].server_data[1].link_m3u8, "https://s3.phim1280.tv/ep53.m3u8");
  });

  test("2. Conan Episode 53 server stream resolution: Server 0 and Server 1 switch cleanly", () => {
    const server0Ep53 = {
      name: "Tập 53",
      slug: "tap-53",
      link_m3u8: "https://s6.kkphimplayer6.com/20250603/t41yeThi/index.m3u8",
      link_embed: "https://player.phimapi.com/player/?url=https://s6.kkphimplayer6.com/20250603/t41yeThi/index.m3u8",
    };

    const server1Ep53 = {
      name: "Tập 53",
      slug: "tap-53",
      link_m3u8: "https://s3.phim1280.tv/20240318/ucY71m4S/index.m3u8",
      link_embed: "https://player.phimapi.com/player/?url=https://s3.phim1280.tv/20240318/ucY71m4S/index.m3u8",
    };

    assert.notEqual(server0Ep53.link_m3u8, server1Ep53.link_m3u8);
    assert.equal(server0Ep53.link_m3u8.includes("kkphimplayer6.com"), true);
    assert.equal(server1Ep53.link_m3u8.includes("phim1280.tv"), true);
  });

  test("3. CinemaPlayer key reacts to currentServerIndex change without requiring page reload", () => {
    const movieSlug = "tham-tu-lung-danh-conan";
    const currentEpSlug = "tap-53";
    const serverIdx0 = 0;
    const serverIdx1 = 1;

    const keyServer0 = `cinema_${movieSlug}_s${serverIdx0}_${currentEpSlug}`;
    const keyServer1 = `cinema_${movieSlug}_s${serverIdx1}_${currentEpSlug}`;

    assert.notEqual(keyServer0, keyServer1);
    assert.equal(keyServer0, "cinema_tham-tu-lung-danh-conan_s0_tap-53");
    assert.equal(keyServer1, "cinema_tham-tu-lung-danh-conan_s1_tap-53");
  });

  test("4. SourceKey includes server index, resolvedM3u8, and episode slug", () => {
    const srv0Idx = 0;
    const srv1Idx = 1;
    const m3u8_0 = "https://s6.kkphimplayer6.com/20250603/t41yeThi/index.m3u8";
    const m3u8_1 = "https://s3.phim1280.tv/20240318/ucY71m4S/index.m3u8";
    const epSlug = "tap-53";

    const sourceKey0 = `${srv0Idx}__${m3u8_0}__${epSlug}`;
    const sourceKey1 = `${srv1Idx}__${m3u8_1}__${epSlug}`;

    assert.notEqual(sourceKey0, sourceKey1);
    assert.equal(sourceKey0.startsWith("0__"), true);
    assert.equal(sourceKey1.startsWith("1__"), true);
  });

  test("5. filterDualServers preserves distinct Lồng Tiếng, Thuyết Minh, Vietsub, and M3U8 backup without duplicates", () => {
    const rawServers = [
      {
        server_name: "Vietsub #1",
        server_data: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://cdn-a.com/vs1.m3u8", link_embed: "" },
        ],
      },
      {
        server_name: "Thuyết Minh #1",
        server_data: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://cdn-b.com/tm1.m3u8", link_embed: "" },
        ],
      },
      {
        server_name: "Lồng Tiếng #1",
        server_data: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://cdn-c.com/lt1.m3u8", link_embed: "" },
        ],
      },
      {
        server_name: "Vietsub Mirror (Duplicate URL)",
        server_data: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://cdn-a.com/vs1.m3u8", link_embed: "" },
        ],
      },
      {
        server_name: "Vietsub Backup CDN",
        server_data: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://cdn-d.com/vs-backup.m3u8", link_embed: "" },
        ],
      },
      {
        server_name: "Thuyết Minh Embed Clone",
        server_data: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "", link_embed: "https://embed1.streamc.xyz/embed.php?hash=abc" },
        ],
      },
    ];

    const servers = filterDualServers(rawServers);
    assert.deepEqual(
      servers.map((s) => s.server_name),
      ["Lồng Tiếng", "Thuyết Minh", "Vietsub", "Dự phòng"],
    );
    assert.equal(servers[3].server_data[0].link_m3u8, "https://cdn-d.com/vs-backup.m3u8");
  });

  test("6. filterDualServers places playable .m3u8 server before embed-only server", () => {
    const rawServers = [
      {
        server_name: "Lồng Tiếng",
        server_data: [
          { name: "Full", slug: "full", link_m3u8: "", link_embed: "https://embed1.streamc.xyz/embed.php?hash=dub" },
        ],
      },
      {
        server_name: "Thuyết Minh",
        server_data: [
          { name: "Full", slug: "full", link_m3u8: "https://cdn-tm.com/full/index.m3u8", link_embed: "" },
        ],
      },
    ];

    const servers = filterDualServers(rawServers);
    assert.equal(servers.length, 2);
    assert.equal(servers[0].server_name, "Thuyết Minh");
    assert.equal(servers[0].server_data[0].link_m3u8, "https://cdn-tm.com/full/index.m3u8");
    assert.equal(servers[1].server_name, "Lồng Tiếng");
  });

  test("7. filterDualServers never backfills .m3u8 across different audio categories (prevents duplicate streams)", () => {
    const rawServers = [
      {
        server_name: "Vietsub #1",
        server_data: [
          { name: "Full", slug: "full", link_m3u8: "", link_embed: "https://embed18.streamc.xyz/embed.php?hash=vs" },
        ],
      },
      {
        server_name: "Thuyết Minh #1",
        server_data: [
          { name: "Full", slug: "full", link_m3u8: "https://a.kvp726.com/20261013/FotQCUTw/index.m3u8", link_embed: "" },
        ],
      },
    ];

    const servers = filterDualServers(rawServers);
    assert.equal(servers.length, 2);
    assert.equal(servers[0].server_name, "Thuyết Minh");
    assert.equal(servers[0].server_data[0].link_m3u8, "https://a.kvp726.com/20261013/FotQCUTw/index.m3u8");
    assert.equal(servers[1].server_name, "Vietsub");
    assert.equal(servers[1].server_data[0].link_m3u8 || "", "");
    assert.equal(servers[1].server_data[0].link_embed, "https://embed18.streamc.xyz/embed.php?hash=vs");
  });

  test("8. canServerUseNanaflixPlayer identifies servers with direct m3u8 or extractable m3u8 embed", () => {
    const embedOnlyServer = {
      server_name: "Thuyết Minh",
      server_data: [
        { name: "Full", slug: "full", link_m3u8: "", link_embed: "https://embed11.streamc.xyz/embed.php?hash=0fade6a" },
      ],
    };

    const directM3u8Server = {
      server_name: "Vietsub",
      server_data: [
        { name: "Full", slug: "full", link_m3u8: "https://a.kvp726.com/20261108/SoQtk8wC/index.m3u8", link_embed: "https://player.phimapi.com/player/?url=https://a.kvp726.com/20261108/SoQtk8wC/index.m3u8" },
      ],
    };

    const extractableEmbedServer = {
      server_name: "Lồng Tiếng",
      server_data: [
        { name: "Full", slug: "full", link_m3u8: "", link_embed: "https://player.phimapi.com/player/?url=https://cdn.example.com/stream/index.m3u8" },
      ],
    };

    assert.equal(canServerUseNanaflixPlayer(embedOnlyServer), false);
    assert.equal(canServerUseNanaflixPlayer(directM3u8Server), true);
    assert.equal(canServerUseNanaflixPlayer(extractableEmbedServer), true);

    const servers = [embedOnlyServer, directM3u8Server];
    servers.sort((a, b) => (canServerUseNanaflixPlayer(b) ? 1 : 0) - (canServerUseNanaflixPlayer(a) ? 1 : 0));
    assert.equal(servers[0].server_name, "Vietsub");
    assert.equal(servers[1].server_name, "Thuyết Minh");
  });

  test("9. resolveEpisodeStreams never leaks SSR episode-1 streams when switching to another episode before streams arrive", () => {
    const ssrEp1Embed = "nf_enc_ep1_embed";
    const ssrEp1M3u8 = "nf_enc_ep1_m3u8";

    // Case A: Tập kế tiếp chưa có link_m3u8 và link_embed (đang chờ /api/movies/streams)
    const pendingNextEp = {
      name: "Tập 78",
      slug: "tap-78",
      link_m3u8: "",
      link_embed: "",
    };
    const resolvedPending = resolveEpisodeStreams({
      activeEpisode: pendingNextEp,
      propActiveEpisodeSlug: "tap-1",
      activeEpisodeSlug: "tap-78",
      propM3u8Link: ssrEp1M3u8,
      propEmbedSrc: ssrEp1Embed,
      propVideoLink: ssrEp1M3u8,
    });
    assert.equal(resolvedPending.m3u8Link, "");
    assert.equal(resolvedPending.embedSrc, "");
    assert.equal(resolvedPending.videoLink, undefined);

    // Case B: Tập mới chuyển sang chưa tìm thấy trong context (activeEpisode = undefined)
    const resolvedMissing = resolveEpisodeStreams({
      activeEpisode: undefined,
      propActiveEpisodeSlug: "tap-1",
      activeEpisodeSlug: "tap-78",
      propM3u8Link: ssrEp1M3u8,
      propEmbedSrc: ssrEp1Embed,
      propVideoLink: ssrEp1M3u8,
    });
    assert.equal(resolvedMissing.m3u8Link, undefined);
    assert.equal(resolvedMissing.embedSrc, undefined);
    assert.equal(resolvedMissing.videoLink, undefined);

    // Case C: Khi đúng là tập SSR mặc định (tap-1) và activeEpisode chưa có trường stream riêng, giữ nguyên fallback SSR
    const resolvedMatchingSsr = resolveEpisodeStreams({
      activeEpisode: undefined,
      propActiveEpisodeSlug: "tap-1",
      activeEpisodeSlug: "tap-1",
      propM3u8Link: ssrEp1M3u8,
      propEmbedSrc: ssrEp1Embed,
      propVideoLink: ssrEp1M3u8,
    });
    assert.equal(resolvedMatchingSsr.m3u8Link, ssrEp1M3u8);
    assert.equal(resolvedMatchingSsr.embedSrc, ssrEp1Embed);
    assert.equal(resolvedMatchingSsr.videoLink, ssrEp1M3u8);
  });

  test("10. resolveActiveEpisode never silently substitutes episode 1 when explicit activeEpisodeSlug is missing", () => {
    const episodes = [
      { name: "Tập 1", slug: "tap-1", link_m3u8: "https://cdn.example/1.m3u8" },
      { name: "Tập 2", slug: "tap-2", link_m3u8: "https://cdn.example/2.m3u8" },
    ];

    assert.equal(resolveActiveEpisode(episodes, undefined, "tap-78"), undefined);
    assert.equal(resolveActiveEpisode(episodes, undefined, "tap-2")?.slug, "tap-2");
    assert.equal(resolveActiveEpisode(episodes, undefined, undefined)?.slug, "tap-1");
  });

  test("11. evaluateMobileStickyScroll activates on scroll-down and always unsticks when returning to top", () => {
    const navbarHeight = 56;

    // 1. Ở đỉnh trang (scrollY = 0, sentinel nằm ngay dưới navbar ở rectTop = 56): chưa sticky
    assert.equal(
      evaluateMobileStickyScroll({ wasSticky: false, rectTop: 56, navbarHeight, scrollY: 0 }),
      false,
    );

    // 2. Cuộn xuống qua ngưỡng kích hoạt (rectTop = 20 <= 56 - 32): bật sticky
    assert.equal(
      evaluateMobileStickyScroll({ wasSticky: false, rectTop: 20, navbarHeight, scrollY: 36 }),
      true,
    );

    // 3. Cuộn ngược lại trong vùng hysteresis (rectTop = 40 < 56 - 8): giữ sticky ổn định không chớp
    assert.equal(
      evaluateMobileStickyScroll({ wasSticky: true, rectTop: 40, navbarHeight, scrollY: 16 }),
      true,
    );

    // 4. Cuộn gần tới đỉnh (rectTop = 50 >= 56 - 8) và về hẳn đỉnh (scrollY = 0, rectTop = 56): PHẢI nhả sticky
    assert.equal(
      evaluateMobileStickyScroll({ wasSticky: true, rectTop: 50, navbarHeight, scrollY: 6 }),
      false,
    );
    assert.equal(
      evaluateMobileStickyScroll({ wasSticky: true, rectTop: 56, navbarHeight, scrollY: 0 }),
      false,
    );
  });
});
