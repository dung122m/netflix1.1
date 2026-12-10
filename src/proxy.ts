import { NextRequest, NextResponse } from "next/server";
import { getRequestId } from "@/lib/requestId";
import { setBoundedMap } from "@/lib/boundedMap";

/**
 * Enterprise Edge Middleware for Nanaflix
 * - Chặn bot quét lỗ hổng tự động (Malicious Scanners / Exploit Probes)
 * - Chặn các đường dẫn dò quét (.env, .git, wp-admin, phpmyadmin...)
 * - Chặn các phương thức HTTP nguy hiểm (TRACE, TRACK)
 * - Tự động gắn Request ID & Security Headers
 * - Buộc chống cache (No-Store / Private) đối với API riêng tư
 */

// Danh sách các User-Agent của công cụ quét mã độc / Pentest bots
const MALICIOUS_USER_AGENTS = [
  /sqlmap/i,
  /nikto/i,
  /wpscan/i,
  /acunetix/i,
  /masscan/i,
  /zgrab/i,
  /gobuster/i,
  /dirbuster/i,
  /nmap/i,
  /censys/i,
];

// Danh sách các User-Agent cào dữ liệu hung hãn không mong muốn (chặn sớm tại Edge để triệt tiêu tải Redis DB1 & DB3)
// Giữ nguyên Googlebot, Bingbot và các Verified Search Bots hợp lệ
const AGGRESSIVE_SCRAPER_USER_AGENTS = [
  /gptbot/i,
  /chatgpt/i,
  /claude/i,
  /anthropic/i,
  /cohere/i,
  /perplexity/i,
  /diffbot/i,
  /omgili/i,
  /meta-externalagent/i,
  /meta-externalfetcher/i,
  /facebookcatalog/i,
  /turnitin/i,
  /amazonbot/i,
  /bytespider/i,
  /petalbot/i,
  /baiduspider/i,
  /sogou/i,
  /yisouspider/i,
  /360spider/i,
  /yandex/i,
  /ahrefsbot/i,
  /semrushbot/i,
  /dotbot/i,
  /mj12bot/i,
  /dataforseobot/i,
  /blexbot/i,
  /seekport/i,
  /screaming\s*frog/i,
  /zoominfobot/i,
  /exabot/i,
  /ccbot/i,
  /python-requests/i,
  /python-urllib/i,
  /python/i,
  /httpx/i,
  /scrapy/i,
  /aiohttp/i,
  /go-http-client/i,
  /node-fetch/i,
  /undici/i,
  /axios/i,
  /curl\//i,
  /wget\//i,
  /okhttp/i,
  /java\//i,
  /reqwest/i,
  /libwww-perl/i,
  /guzzlehttp/i,
  /postmanruntime/i,
  /insomnia/i,
  /httpie/i,
  /headless/i,
  /playwright/i,
  /phantomjs/i,
  /selenium/i,
  /puppeteer/i,
  /heritrix/i,
  /ia_archiver/i,
  /archive\.org_bot/i,
];

// Các quốc gia nguồn botnet cào dữ liệu chính trong log Cloudflare (chặn trực tiếp tại Edge)
const BLOCKED_EDGE_COUNTRIES = new Set(["CN", "RU", "BY", "KP"]);

// In-Memory Multi-Tier Edge Rate Limiter (Bảo vệ toàn diện, 0 Redis commands)
interface EdgeRateLimitRecord {
  count: number;
  resetAt: number;
}
const EDGE_RATE_LIMIT_STORE = new Map<string, EdgeRateLimitRecord>();
const MAX_EDGE_RATE_LIMIT_ENTRIES = 10000;

interface EdgeTierRule {
  prefix: string;
  name: string;
  maxRequests: number;
  windowMs: number;
}

/**
 * Chuẩn hóa IP Subnet:
 * - IPv4: chuẩn hóa về dải /24 (3 octet đầu, vd: 222.141.5.0/24) để chặn botnet xoay IP trong cùng dải ISP.
 * - IPv6: chuẩn hóa lấy 3 nhóm hex đầu (prefix /48) để gom cụm các botnet/crawler
 *   tự động xoay hàng ngàn địa chỉ IPv6 con trong cùng một hạ tầng datacenter.
 */
export function normalizeClientIpSubnet(ip: string): string {
  if (!ip || ip === "unknown") return "unknown";
  let clean = ip.trim().toLowerCase();
  if (clean.startsWith("::ffff:")) {
    clean = clean.slice(7);
  }
  if (clean.includes(":")) {
    const blocks = clean.split(":").filter(Boolean);
    if (blocks.length >= 3) {
      return `v6:${blocks.slice(0, 3).join(":")}`;
    }
    return clean;
  }
  const octets = clean.split(".");
  if (octets.length === 4 && octets.every((o) => /^\d+$/.test(o))) {
    return `v4:${octets[0]}.${octets[1]}.${octets[2]}`;
  }
  return clean;
}

const EDGE_TIER_RULES: EdgeTierRule[] = [
  { prefix: "/api/movies/recommendations", name: "đề xuất phim", maxRequests: 12, windowMs: 10_000 },
  { prefix: "/api/recommendations/for-you", name: "gợi ý phim", maxRequests: 12, windowMs: 10_000 },
  { prefix: "/api/comments", name: "bình luận", maxRequests: 20, windowMs: 10_000 },
  { prefix: "/api/record-view", name: "lịch sử xem", maxRequests: 10, windowMs: 10_000 },
  { prefix: "/api/search-suggest", name: "gợi ý tìm kiếm", maxRequests: 30, windowMs: 10_000 },
  { prefix: "/dien-vien/", name: "trang diễn viên", maxRequests: 15, windowMs: 10_000 },
  { prefix: "/movies/", name: "trang phim", maxRequests: 25, windowMs: 10_000 },
  { prefix: "/browse", name: "trang khám phá", maxRequests: 20, windowMs: 10_000 },
  { prefix: "/live", name: "trang trực tiếp", maxRequests: 20, windowMs: 10_000 },
];

// Danh sách các đường dẫn dò quét lỗ hổng phổ biến của botnet
const BLOCKED_PATH_PATTERNS = [
  /^\/\.env(\..*)?$/i,
  /^\/\.git(\/.*)?$/i,
  /^\/\.aws(\/.*)?$/i,
  /^\/\.ds_store$/i,
  /^\/wp-(admin|login|includes|content)(\/.*)?$/i,
  /^\/xmlrpc\.php$/i,
  /^\/phpmyadmin(\/.*)?$/i,
  /^\/actuator(\/.*)?$/i,
  /^\/\.htaccess$/i,
  /^\/web\.config$/i,
  /^\/telescope(\/.*)?$/i,
];

/**
 * Constant-time string comparison for Edge Middleware (Zero external dependencies)
 */
function timingSafeEqualString(a?: string | null, b?: string | null): boolean {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Origin Protection & Direct Vercel Domain Bypass Defense
 * - Protects Vercel origin from being bypassed directly via *.vercel.app.
 * - Enforces requests arrive through Cloudflare Edge proxy using shared EDGE_ORIGIN_SECRET.
 * - Safe by default: Fails open if EDGE_ORIGIN_SECRET is not configured or in development/test/preview.
 */
export function checkOriginProtection(req: NextRequest): NextResponse | null {
  const edgeSecret = process.env.EDGE_ORIGIN_SECRET?.trim();
  if (!edgeSecret) {
    // If not configured, fail-open to prevent breaking unconfigured environments
    return null;
  }

  const host = (req.headers.get("host") || req.nextUrl.host || "")
    .toLowerCase()
    .split(":")[0];
  const userAgent = req.headers.get("user-agent") || "";

  // Bypass for local development, standalone tests, and Vercel preview/deployment screenshot environments
  const isTest = process.env.NODE_ENV === "test" || process.env.APP_ENV === "test";
  const isDev = process.env.NODE_ENV === "development";
  const isPreview = process.env.VERCEL_ENV === "preview" || process.env.APP_ENV === "preview";
  const isLoopback = req.nextUrl.hostname === "localhost" || req.nextUrl.hostname === "127.0.0.1";
  const isVercelDeployment = host.includes("-projects.vercel.app") || (host.endsWith(".vercel.app") && host.includes("-"));
  const isVercelBot = host.endsWith(".vercel.app") && userAgent.includes("HeadlessChrome");

  const isForcedTest = Boolean(req.headers.get("x-test-enforce-origin-protection"));
  if (!isForcedTest && (isTest || isDev || isPreview || isLoopback || isVercelDeployment || isVercelBot)) {
    return null;
  }
  const customDomain = (process.env.CUSTOM_DOMAIN || process.env.NEXT_PUBLIC_APP_URL || "")
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    .split(":")[0]
    .toLowerCase();

  // 1. Direct *.vercel.app origin bypass detection
  if (customDomain && host.endsWith(".vercel.app") && host !== customDomain) {
    // For browser GET/HEAD requests, redirect permanently (308) to official custom domain
    if (req.method === "GET" || req.method === "HEAD") {
      const targetUrl = new URL(req.nextUrl.pathname + req.nextUrl.search, `https://${customDomain}`);
      return NextResponse.redirect(targetUrl, 308);
    }
    // For API calls directly targeting *.vercel.app origin, reject with 403 Forbidden
    return new NextResponse(
      JSON.stringify({
        error: "Truy cập trực tiếp origin bị từ chối. Vui lòng truy cập qua domain chính thức.",
      }),
      {
        status: 403,
        headers: {
          "Content-Type": "application/json",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  // 2. Validate secret header injected by Cloudflare Transform Rule (supporting both standard headers)
  const incomingSecret = (req.headers.get("x-nanaflix-edge-secret") || req.headers.get("x-edge-origin-secret"))?.trim();
  if (!incomingSecret || !timingSafeEqualString(incomingSecret, edgeSecret)) {
    return new NextResponse(
      JSON.stringify({
        error: "Truy cập không hợp lệ. Yêu cầu kết nối qua Cloudflare Edge Proxy.",
      }),
      {
        status: 403,
        headers: {
          "Content-Type": "application/json",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  return null;
}

export function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const method = req.method.toUpperCase();
  const requestId = getRequestId(req);

  const clientIp =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  // 1. Chặn các phương thức HTTP nguy hiểm
  if (method === "TRACE" || method === "TRACK") {
    return new NextResponse("Method Not Allowed", {
      status: 405,
      headers: {
        Allow: "GET, POST, PUT, DELETE, PATCH, HEAD, OPTIONS",
        "X-Request-Id": requestId,
      },
    });
  }

  // 1.1 Khai tử endpoint cũ /api/img-thumb trực tiếp tại Edge (410 Gone)
  if (pathname.startsWith("/api/img-thumb")) {
    return new NextResponse("Endpoint retired", {
      status: 410,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "X-Request-Id": requestId,
      },
    });
  }

  // 2. Chặn các đường dẫn dò quét nhạy cảm
  for (const pattern of BLOCKED_PATH_PATTERNS) {
    if (pattern.test(pathname)) {
      return new NextResponse("Not Found", {
        status: 404,
        headers: {
          "X-Content-Type-Options": "nosniff",
          "X-Request-Id": requestId,
          "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
        },
      });
    }
  }

  // 3. Chặn các User-Agent của công cụ quét tự động
  const userAgent = req.headers.get("user-agent") || "";
  for (const agentPattern of MALICIOUS_USER_AGENTS) {
    if (agentPattern.test(userAgent)) {
      return new NextResponse("Forbidden Access", {
        status: 403,
        headers: {
          "X-Content-Type-Options": "nosniff",
          "X-Request-Id": requestId,
          "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
        },
      });
    }
  }

  // 3.1 Chặn các bot cào dữ liệu hung hãn không mong muốn (tiết kiệm 100% Redis commands)
  for (const scraperPattern of AGGRESSIVE_SCRAPER_USER_AGENTS) {
    if (scraperPattern.test(userAgent)) {
      return new NextResponse("Forbidden Access - Automated Scraper Disallowed", {
        status: 403,
        headers: {
          "X-Content-Type-Options": "nosniff",
          "X-Request-Id": requestId,
          "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
        },
      });
    }
  }

  // 3.1.1 Chặn các quốc gia botnet cào dữ liệu (cf-ipcountry) ngay tại Edge
  const cfCountry = (req.headers.get("cf-ipcountry") || "").trim().toUpperCase();
  if (cfCountry && BLOCKED_EDGE_COUNTRIES.has(cfCountry)) {
    return new NextResponse("Forbidden Access", {
      status: 403,
      headers: {
        "X-Content-Type-Options": "nosniff",
        "X-Request-Id": requestId,
        "Cache-Control": "private, no-store",
      },
    });
  }

  // 3.2 Chặn tuyệt đối các bot/crawler lạ và chặn search bot vào /browse, /dien-vien/, /live, /api/*
  const isSearchBot = /googlebot|bingbot|duckduckbot|slurp/i.test(userAgent);
  const isGenericBot = /bot\b|crawler\b|spider\b|scraper\b|archiver\b|fetcher\b|\b(uptime|monitor)\b/i.test(userAgent);
  if (isGenericBot && !isSearchBot) {
    return new NextResponse("Forbidden Access - Bots Disallowed", {
      status: 403,
      headers: {
        "X-Content-Type-Options": "nosniff",
        "X-Request-Id": requestId,
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    });
  }

  if (
    isSearchBot &&
    (pathname.startsWith("/browse") ||
      pathname.startsWith("/api/") ||
      pathname.startsWith("/dien-vien/") ||
      pathname.startsWith("/live"))
  ) {
    return new NextResponse("Forbidden - Bot crawling on browse/api routes is disallowed", {
      status: 403,
      headers: {
        "X-Content-Type-Options": "nosniff",
        "X-Request-Id": requestId,
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    });
  }


  // 4. Kiểm tra bảo vệ Origin (Chống bypass Cloudflare qua *.vercel.app)
  const originBlock = checkOriginProtection(req);
  if (originBlock) {
    originBlock.headers.set("X-Request-Id", requestId);
    return originBlock;
  }

  // 4.0 Tương thích ngược: Chỉ chuyển hướng khi truy cập URL gốc `/` có kèm tham số lọc phim chuyên biệt
  // để trang chủ `/` thuần túy luôn luôn giữ nguyên đường dẫn gốc `/` mà không bị nhảy sang `/browse`
  if (pathname === "/") {
    const BROWSE_FILTER_PARAMS = new Set([
      "type",
      "category",
      "country",
      "year",
      "sort",
      "keyword",
      "genre",
      "actor",
      "director",
      "page",
    ]);
    const hasFilterParams = Array.from(req.nextUrl.searchParams.keys()).some((k) =>
      BROWSE_FILTER_PARAMS.has(k.toLowerCase())
    );
    if (hasFilterParams) {
      const browseUrl = req.nextUrl.clone();
      browseUrl.pathname = "/browse";
      browseUrl.searchParams.delete("_rsc");
      const redirectRes = NextResponse.redirect(browseUrl, 307);
      redirectRes.headers.set("X-Request-Id", requestId);
      return redirectRes;
    }
  }

  // 4.1 Chuẩn hóa URL trang diễn viên: Chuyển hướng 308 vĩnh viễn từ /dien-vien/:slug?id=:id sang /dien-vien/:id-:slug
  // Loại bỏ hoàn toàn query param ?id= để Next.js ISR / Edge Cache hoạt động 100% không bị Dynamic Rendering
  if (pathname.startsWith("/dien-vien/")) {
    const rawId = req.nextUrl.searchParams.get("id")?.trim();
    if (rawId && /^\d+$/.test(rawId)) {
      const rawSlug = pathname.slice("/dien-vien/".length).trim();
      if (rawSlug) {
        let cleanNameSlug = rawSlug;
        const prefixMatch = cleanNameSlug.match(/^(\d+)(?:-(.*))?$/);
        if (prefixMatch) {
          cleanNameSlug = prefixMatch[2] || "";
        } else {
          const suffixMatch = cleanNameSlug.match(/^(.*?)-(\d+)$/);
          if (suffixMatch) {
            cleanNameSlug = suffixMatch[1];
          }
        }

        const canonicalSlug = cleanNameSlug ? `${rawId}-${cleanNameSlug}` : rawId;
        const nextUrl = req.nextUrl.clone();
        nextUrl.pathname = `/dien-vien/${canonicalSlug}`;
        nextUrl.searchParams.delete("id");

        const redirectRes = NextResponse.redirect(nextUrl, 308);
        redirectRes.headers.set("X-Request-Id", requestId);
        redirectRes.headers.set("Cache-Control", "public, max-age=86400, s-maxage=86400");
        return redirectRes;
      }
    }
  }

  // 4.2 Chuẩn hóa URL trang phim: Loại bỏ các query param rác (chống Cache-Busting của bot cào)
  // Giữ nguyên `_rsc` để không phá vỡ client navigation / prefetch RSC của Next.js
  if (pathname.startsWith("/movies/")) {
    const allowedMovieParams = new Set(["ep", "server", "source", "_rsc"]);
    const searchParams = req.nextUrl.searchParams;
    const hasJunkParams = Array.from(searchParams.keys()).some(
      (k) => !allowedMovieParams.has(k)
    );
    if (hasJunkParams) {
      const cleanUrl = req.nextUrl.clone();
      Array.from(searchParams.keys()).forEach((k) => {
        if (!allowedMovieParams.has(k)) {
          cleanUrl.searchParams.delete(k);
        }
      });
      const redirectRes = NextResponse.redirect(cleanUrl, 308);
      redirectRes.headers.set("X-Request-Id", requestId);
      redirectRes.headers.set("Cache-Control", "public, max-age=86400, s-maxage=86400");
      return redirectRes;
    }
  }

  // 4.3 Giới hạn tần suất Edge đa tầng (Multi-tier Edge Rate Limiting - 0 Redis commands)
  const isLoopback = req.nextUrl.hostname === "localhost" || req.nextUrl.hostname === "127.0.0.1";
  const isDev = process.env.NODE_ENV === "development";
  const isTest = process.env.NODE_ENV === "test" || process.env.APP_ENV === "test";
  const isPrefetch =
    req.headers.get("purpose") === "prefetch" ||
    req.headers.get("next-router-prefetch") === "1" ||
    req.headers.get("x-nextjs-data") === "1" ||
    req.nextUrl.searchParams.has("_rsc");

  if (!isSearchBot && !isLoopback && !isDev && !isTest) {
    const matchedTier = EDGE_TIER_RULES.find((tier) => pathname.startsWith(tier.prefix));
    if (matchedTier) {
      const isApiRoute = pathname.startsWith("/api/");
      const effectiveLimit =
        isPrefetch && !isApiRoute ? matchedTier.maxRequests * 2 : matchedTier.maxRequests;
      const ipSubnet = normalizeClientIpSubnet(clientIp);
      const rlKey = `${ipSubnet}:${matchedTier.prefix}${isPrefetch && !isApiRoute ? ":pf" : ""}`;
      const now = Date.now();
      const record = EDGE_RATE_LIMIT_STORE.get(rlKey);

      if (record && record.resetAt > now) {
        record.count++;
        if (record.count > effectiveLimit) {
          return new NextResponse(
            JSON.stringify({
              error: "Too Many Requests",
              message: `Tần suất truy cập ${matchedTier.name} vượt ngưỡng an toàn. Vui lòng thử lại sau.`,
            }),
            {
              status: 429,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": "60",
                "X-Request-Id": requestId,
                "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
              },
            }
          );
        }
      } else {
        setBoundedMap(EDGE_RATE_LIMIT_STORE, rlKey, {
          count: 1,
          resetAt: now + matchedTier.windowMs,
        }, MAX_EDGE_RATE_LIMIT_ENTRIES);
      }
    }
  }

  // 5. Cho phép request tiếp tục và gắn Security Headers
  const response = NextResponse.next();

  response.headers.set("X-Request-Id", requestId);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), browsing-topics=()"
  );

  // 5. Ngăn chặn tuyệt đối CDN / Cache proxy lưu dữ liệu người dùng riêng tư hoặc trang quản trị/cá nhân
  const isPrivateResource =
    pathname.startsWith("/api/user/") ||
    pathname.startsWith("/api/notifications") ||
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/my-list");

  // Nếu request có Authorization header hoặc truy cập tài nguyên riêng tư, buộc no-store
  const hasAuthHeader = req.headers.has("authorization");

  if (isPrivateResource || hasAuthHeader) {
    response.headers.set(
      "Cache-Control",
      "private, no-cache, no-store, max-age=0, must-revalidate"
    );
    response.headers.set("Pragma", "no-cache");
    response.headers.set("CDN-Cache-Control", "no-store");
    response.headers.set("Vercel-CDN-Cache-Control", "no-store");
    response.headers.set("Cloudflare-CDN-Cache-Control", "no-store");
  } else if ((pathname === "/browse" || pathname.startsWith("/movies/")) && method === "GET") {
    response.headers.set("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
    response.headers.set("CDN-Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
    response.headers.set("Vercel-CDN-Cache-Control", "max-age=1800, stale-while-revalidate=3600");
    response.headers.set("Cloudflare-CDN-Cache-Control", "public, max-age=1800, stale-while-revalidate=3600");
    response.headers.append("Vary", "RSC, Next-Router-State-Tree, Next-Url");
  } else if (pathname.startsWith("/dien-vien/") && method === "GET") {
    response.headers.set("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    response.headers.set("CDN-Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    response.headers.set("Vercel-CDN-Cache-Control", "max-age=86400, stale-while-revalidate=604800");
    response.headers.set("Cloudflare-CDN-Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    response.headers.append("Vary", "RSC, Next-Router-State-Tree, Next-Url");
  } else if (pathname === "/live" && method === "GET") {
    response.headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
    response.headers.set("CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
    response.headers.set("Vercel-CDN-Cache-Control", "max-age=60, stale-while-revalidate=120");
    response.headers.set("Cloudflare-CDN-Cache-Control", "public, max-age=60, stale-while-revalidate=120");
    response.headers.append("Vary", "RSC, Next-Router-State-Tree, Next-Url");
  }

  // 6. Nếu request mang header rsc: 1 nhưng không có query param _rsc (soft navigation không qua prefetch),
  // gắn private để Cloudflare không cache đè text/x-component lên URL HTML sạch của người dùng gõ trực tiếp.
  // Khi prefetch được bật, Next.js luôn gắn ?_rsc=... vào URL nên Cloudflare Edge cache riêng biệt 100% trong 20ms.
  const isHeaderOnlyRsc = req.headers.get("rsc") === "1" && !req.nextUrl.searchParams.has("_rsc");
  if (isHeaderOnlyRsc) {
    response.headers.set("Cloudflare-CDN-Cache-Control", "private, no-cache");
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Khớp tất cả request đường dẫn trừ các file tĩnh:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files with common extensions (images, fonts, media)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff|woff2|ttf|mp4|webm)$).*)",
  ],
};
