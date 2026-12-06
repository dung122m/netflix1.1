import { AthleteProfile } from "./types";
import { cacheService } from "@/lib/cache";
import { getR2AssetUrl } from "@/lib/r2";
import { optimizeEspnHeadshotUrl } from "./footballScoreService";



/**
 * Làm sạch và chuẩn hóa text an toàn
 */
function sanitizeString(str?: string): string | undefined {
  if (!str || typeof str !== "string") return undefined;
  const trimmed = str.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Danh sách hostname được phép tải ảnh/cờ nhằm ngăn chặn SSRF và truy cập tài nguyên nội bộ
 */
const ALLOWED_PHOTO_HOSTS = new Set([
  "media.nanaflix.asia",
  "upload.wikimedia.org",
  "commons.wikimedia.org",
  "thumb.wikimedia.org",
  "a.espncdn.com",
  "espncdn.com",
]);

const ALLOWED_FLAG_HOSTS = new Set([
  "a.espncdn.com",
  "espncdn.com",
]);

/**
 * Xác thực URL an toàn: Bắt buộc HTTPS và thuộc danh sách hostname cho phép
 */
function isSafeHttpsUrl(urlStr?: string, allowedHosts?: Set<string>): string | undefined {
  if (!urlStr || typeof urlStr !== "string") return undefined;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:") return undefined;
    const hostname = parsed.hostname.toLowerCase();
    if (allowedHosts && !allowedHosts.has(hostname)) {
      return undefined;
    }
    return parsed.href;
  } catch {
    return undefined;
  }
}

/**
 * Kiểm tra giấy phép bản quyền có phải là giấy phép mở/miễn phí được phép sử dụng hay không
 * BẮT BUỘC: Nếu không xác minh được giấy phép mở hợp lệ hoặc thuộc diện Fair Use / All Rights Reserved, từ chối sử dụng ảnh!
 */
export function isPermittedOpenLicense(license?: string): boolean {
  if (!license || typeof license !== "string") return false;
  const l = license.trim().toLowerCase();
  // Từ chối tuyệt đối các loại bản quyền đóng, fair use hoặc giới hạn thương mại/sử dụng
  if (
    l.includes("all rights reserved") ||
    l.includes("fair use") ||
    l.includes("copyrighted") ||
    l.includes("restricted") ||
    l.includes("non-commercial") ||
    l.includes("nc")
  ) {
    return false;
  }
  // Chấp nhận Creative Commons, Public Domain, CC0, CC-BY, GFDL, v.v.
  return /^(cc|creative commons|public domain|pd|cc0|gfdl|attribution|free)/i.test(l);
}

/**
 * Truy vấn thông tin tiểu sử từ ESPN Core Athlete API (chính thức, dựa trên athlete ID)
 */
async function fetchEspnCoreAthlete(athleteId: string): Promise<Partial<AthleteProfile> | null> {
  try {
    const url = `https://sports.core.api.espn.com/v2/sports/soccer/athletes/${encodeURIComponent(athleteId)}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(1800),
    });

    if (!res.ok) return null;

    const d = await res.json();
    let birthPlace: string | undefined = undefined;
    if (d.birthPlace?.city) {
      birthPlace = [d.birthPlace.city, d.birthPlace.country].filter(Boolean).join(", ");
    }

    const safeFlag = isSafeHttpsUrl(d.flag?.href, ALLOWED_FLAG_HOSTS);
    const safeHeadshot = isSafeHttpsUrl(d.headshot?.href, ALLOWED_PHOTO_HOSTS);

    return {
      displayName: d.displayName || d.fullName || "",
      citizenship: sanitizeString(d.citizenship),
      flagUrl: safeFlag,
      dateOfBirth: sanitizeString(d.dateOfBirth),
      age: typeof d.age === "number" ? d.age : undefined,
      height: sanitizeString(d.displayHeight),
      weight: sanitizeString(d.displayWeight),
      birthPlace,
      photoUrl: optimizeEspnHeadshotUrl(safeHeadshot),
      photoSource: safeHeadshot ? "espn" : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Lấy thông tin bản quyền và link ảnh trực tiếp từ Wikimedia Commons
 */
async function fetchCommonsImageInfo(fileName: string): Promise<{
  url: string;
  license?: string;
  licenseUrl?: string;
  attribution?: string;
} | null> {
  try {
    const cleanName = fileName.replace(/^File:/i, "");
    const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=File:${encodeURIComponent(
      cleanName,
    )}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=240&format=json`;

    const res = await fetch(url, {
      headers: {
        "User-Agent": "Nanaflix/1.0 (https://nanaflix.asia; support@nanaflix.com)",
      },
      signal: AbortSignal.timeout(1500),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const pages = data.query?.pages;
    if (!pages) return null;

    interface WikiPageInfo {
      imageinfo?: Array<{
        thumburl?: string;
        url?: string;
        extmetadata?: {
          LicenseShortName?: { value?: string };
          UsageTerms?: { value?: string };
          LicenseUrl?: { value?: string };
          Artist?: { value?: string };
          Credit?: { value?: string };
        };
      }>;
    }
    const page = Object.values(pages)[0] as WikiPageInfo | undefined;
    const info = page?.imageinfo?.[0];
    const candidateUrl = info?.thumburl || info?.url;
    if (!candidateUrl) return null;

    // 1. Kiểm tra an toàn URL ảnh (bắt buộc HTTPS & host upload.wikimedia.org / thumb.wikimedia.org)
    const safeUrl = isSafeHttpsUrl(candidateUrl, ALLOWED_PHOTO_HOSTS);
    if (!safeUrl) return null;

    // 2. Xác minh giấy phép: BẮT BUỘC phải là giấy phép mở đã được xác minh
    const license = info.extmetadata?.LicenseShortName?.value || info.extmetadata?.UsageTerms?.value;
    const licenseClean = sanitizeString(license);
    if (!licenseClean || !isPermittedOpenLicense(licenseClean)) {
      return null;
    }

    const licenseUrl = isSafeHttpsUrl(info.extmetadata?.LicenseUrl?.value);
    const artistRaw = info.extmetadata?.Artist?.value || info.extmetadata?.Credit?.value;
    const attribution = artistRaw ? artistRaw.replace(/<[^>]+>/g, "").trim() : undefined;

    return {
      url: safeUrl,
      license: licenseClean,
      licenseUrl,
      attribution: sanitizeString(attribution),
    };
  } catch {
    return null;
  }
}

/**
 * Cấp 1: Đối soát trực tiếp bằng ESPN Player ID (P3681) trên Wikidata SPARQL
 */
async function fetchWikidataPhotoByEspnId(
  athleteId: string,
): Promise<{
  photoUrl: string;
  photoSource: "wikimedia";
  photoLicense?: string;
  photoLicenseUrl?: string;
  photoAttribution?: string;
} | null> {
  try {
    const safeId = athleteId.replace(/["\\]/g, "").trim();
    if (!safeId) return null;

    const sparql = `SELECT ?item ?image WHERE {
      ?item wdt:P3681 "${safeId}".
      ?item wdt:P18 ?image.
    } LIMIT 1`;

    const qUrl = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
    const wRes = await fetch(qUrl, {
      headers: {
        "User-Agent": "Nanaflix/1.0 (https://nanaflix.asia; support@nanaflix.com)",
      },
      signal: AbortSignal.timeout(1500),
    });

    if (!wRes.ok) return null;

    const wData = await wRes.json();
    const rawImageUri = wData.results?.bindings?.[0]?.image?.value;
    if (!rawImageUri) return null;

    const fileName = decodeURIComponent(rawImageUri.split("/Special:FilePath/")[1] || rawImageUri.split("/").pop());
    const commonsInfo = await fetchCommonsImageInfo(fileName);
    if (!commonsInfo || !commonsInfo.license) return null;

    return {
      photoUrl: commonsInfo.url,
      photoSource: "wikimedia",
      photoLicense: commonsInfo.license,
      photoLicenseUrl: commonsInfo.licenseUrl,
      photoAttribution: commonsInfo.attribution,
    };
  } catch {
    return null;
  }
}

/**
 * Cấp 2: Tìm theo tên & đối soát năm sinh bằng 1 batch request wbgetentities
 */
async function fetchWikidataPhotoByName(
  name?: string,
  verifiedDob?: string,
): Promise<{
  photoUrl: string;
  photoSource: "wikimedia";
  photoLicense?: string;
  photoLicenseUrl?: string;
  photoAttribution?: string;
} | null> {
  if (!name || !verifiedDob) {
    return null;
  }

  const safeName = name.slice(0, 80).replace(/[^\p{L}\p{N}\s'-]/gu, "").trim();
  if (safeName.length < 2) return null;

  try {
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      safeName,
    )}&language=en&format=json&type=item&limit=4`;

    const sRes = await fetch(searchUrl, {
      headers: { "User-Agent": "Nanaflix/1.0 (https://nanaflix.asia)" },
      signal: AbortSignal.timeout(1500),
    });

    if (!sRes.ok) return null;

    const sData = await sRes.json();
    const matchedIds: string[] = (sData.search || [])
      .filter((cand: { id?: string; description?: string }) => {
        const desc = (cand.description || "").toLowerCase();
        return Boolean(cand.id && (desc.includes("football") || desc.includes("soccer")));
      })
      .map((cand: { id: string }) => cand.id);

    if (matchedIds.length === 0) return null;

    // Batch fetch mọi candidate trong 1 HTTP call thay vì lặp tuần tự
    const eRes = await fetch(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${matchedIds.join("|")}&props=claims&format=json`,
      {
        headers: { "User-Agent": "Nanaflix/1.0" },
        signal: AbortSignal.timeout(1600),
      },
    );

    if (!eRes.ok) return null;

    const eData = await eRes.json();
    const espnYear = verifiedDob.substring(0, 4);

    for (const candId of matchedIds) {
      const claims = eData.entities?.[candId]?.claims;
      if (!claims) continue;

      const p569Time = claims.P569?.[0]?.mainsnak?.datavalue?.value?.time;
      const wikiYear = typeof p569Time === "string" ? p569Time.substring(1, 5) : "";
      if (wikiYear !== espnYear) continue;

      const p18 = claims.P18?.[0]?.mainsnak?.datavalue?.value;
      if (!p18) continue;

      const commonsInfo = await fetchCommonsImageInfo(p18);
      if (commonsInfo) {
        return {
          photoUrl: commonsInfo.url,
          photoSource: "wikimedia",
          photoLicense: commonsInfo.license || "Creative Commons",
          photoLicenseUrl: commonsInfo.licenseUrl,
          photoAttribution: commonsInfo.attribution,
        };
      }
    }
  } catch {}

  return null;
}

/**
 * Lấy hồ sơ đầy đủ của cầu thủ (tiểu sử + ảnh chân dung)
 * Triển khai Dual-Database L2 Cache (Upstash Redis Live) với key `football:athlete:${cleanId}` (TTL 24h)
 */
export async function getAthleteProfile(
  athleteId: string,
  fallbackName?: string,
): Promise<AthleteProfile | null> {
  const cleanId = String(athleteId || "").trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,64}$/.test(cleanId)) {
    return null;
  }

  const cacheKey = `football:athlete:${cleanId}`;
  return cacheService.fetchOrSet<AthleteProfile | null>(
    cacheKey,
    () => fetchAthleteProfileInternal(cleanId, fallbackName),
    86400 // 24 giờ
  );
}

async function fetchAthleteProfileInternal(
  cleanId: string,
  fallbackName?: string,
): Promise<AthleteProfile | null> {
  try {
    // Bước A: Gọi song song ESPN Core + Wikidata P3681 (đều chỉ phụ thuộc cleanId) để giảm độ trễ nối tiếp
    const [espnBio, directWikiPhoto] = await Promise.all([
      fetchEspnCoreAthlete(cleanId),
      fetchWikidataPhotoByEspnId(cleanId),
    ]);
    const nowIso = new Date().toISOString();

    const baseProfile: AthleteProfile = {
      id: cleanId,
      displayName: espnBio?.displayName || fallbackName || "Cầu thủ",
      citizenship: espnBio?.citizenship,
      flagUrl: espnBio?.flagUrl,
      dateOfBirth: espnBio?.dateOfBirth,
      age: espnBio?.age,
      height: espnBio?.height,
      weight: espnBio?.weight,
      birthPlace: espnBio?.birthPlace,
      photoUrl: espnBio?.photoUrl,
      photoSource: espnBio?.photoSource,
      updatedAt: nowIso,
      provenance: {
        source: "espn-core",
        updatedAt: nowIso,
        fields: {
          bio: espnBio ? "espn-core" : undefined,
          photo: espnBio?.photoUrl ? "espn-core" : undefined,
        },
      },
    };

    // Bước B: Nếu ESPN chưa có ảnh chân dung, ưu tiên ảnh P3681 vừa fetch song song; nếu vẫn thiếu mới tìm theo tên
    if (!baseProfile.photoUrl) {
      const wikiPhoto =
        directWikiPhoto ||
        (await fetchWikidataPhotoByName(
          baseProfile.displayName,
          baseProfile.dateOfBirth,
        ));

      if (wikiPhoto) {
        baseProfile.photoUrl = wikiPhoto.photoUrl;
        baseProfile.photoSource = "wikimedia";
        baseProfile.photoLicense = wikiPhoto.photoLicense;
        baseProfile.photoLicenseUrl = wikiPhoto.photoLicenseUrl;
        baseProfile.photoAttribution = wikiPhoto.photoAttribution;
        baseProfile.provenance = {
          source: baseProfile.citizenship ? "espn-wikidata-hybrid" : "wikidata",
          updatedAt: nowIso,
          fields: {
            bio: baseProfile.citizenship ? "espn-core" : undefined,
            photo: "wikimedia-commons",
          },
        };
      }
    }

    // Bước C: Bổ sung ảnh CDN Cloudflare R2 nếu ESPN và Wikimedia chưa có ảnh
    if (!baseProfile.photoUrl) {
      const r2Photo = getR2AssetUrl(`players/photos/${cleanId}.png`);
      if (r2Photo) {
        baseProfile.photoUrl = r2Photo;
        baseProfile.photoSource = "espn";
      }
    }

    // Nếu không có cả ESPN Bio lẫn ảnh (ID không tồn tại trên hệ thống), không tạo profile rỗng
    if (!espnBio && !baseProfile.photoUrl) {
      return null;
    }

    return baseProfile;
  } catch {
    return null;
  }
}

/**
 * Xóa cache (hỗ trợ kiểm thử)
 */
export function clearAthleteProfileCache() {
  cacheService.clearL1();
}
