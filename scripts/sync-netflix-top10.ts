/**
 * Sync official Netflix Tudum Top 10 TSV snapshots to Upstash Redis.
 *
 * Designed to run offline via GitHub Actions (once per week) so the Next.js
 * web server never downloads the ~32 MB countries TSV or runs matching on requests.
 *
 * Usage:
 *   npx tsx scripts/sync-netflix-top10.ts
 *   npx tsx scripts/sync-netflix-top10.ts --dry-run
 */
import { Redis } from "@upstash/redis";
import { normalizeForMatch } from "../src/lib/stringUtils";
import { pruneMovieForClient } from "../src/lib/movieMedia";
import {
  fetchTmdbEndpoint,
  type TmdbMovieCredit,
} from "../src/services/tmdbService";
import { matchTmdbMoviesWithSources } from "../src/services/tmdb/movieMatcher";
import {
  NETFLIX_TOP10_REDIS_KEYS,
  NETFLIX_TOP10_TTL_SECONDS,
  type NetflixRegion,
  type NetflixTop10Item,
  type NetflixTop10Snapshot,
} from "../src/services/netflix/netflixTop10Service";

const NETFLIX_GLOBAL_TSV_URL =
  "https://www.netflix.com/tudum/top10/data/all-weeks-global.tsv";
const NETFLIX_COUNTRIES_TSV_URL =
  "https://www.netflix.com/tudum/top10/data/all-weeks-countries.tsv";

interface NetflixCandidate {
  week: string;
  category: "Films" | "TV";
  weeklyRank: number;
  title: string;
  cumulativeWeeks: number;
}

function cleanShowTitle(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s*:\s*(Season|Part|Volume|Series|Chapter|Book|Limited Series)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseGlobalTsv(tsv: string): { week: string; candidates: NetflixCandidate[] } {
  const lines = tsv.split(/\r?\n/);
  if (lines.length < 2) return { week: "", candidates: [] };

  const header = lines[0].split("\t").map((h) => h.trim());
  const idxWeek = header.indexOf("week");
  const idxCategory = header.indexOf("category");
  const idxRank = header.indexOf("weekly_rank");
  const idxTitle = header.indexOf("show_title");
  const idxWeeks = header.indexOf("cumulative_weeks_in_top_10");

  if (idxWeek < 0 || idxCategory < 0 || idxRank < 0 || idxTitle < 0) {
    throw new Error("Unexpected Netflix global TSV schema");
  }

  let latestWeek = "";
  const rawRows: NetflixCandidate[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split("\t");
    const week = cols[idxWeek]?.trim() || "";
    if (!week) continue;

    if (week > latestWeek) {
      latestWeek = week;
      rawRows.length = 0;
    }
    if (week !== latestWeek) continue;

    const rawCat = cols[idxCategory]?.trim() || "";
    const category: "Films" | "TV" = rawCat.toLowerCase().includes("tv") ? "TV" : "Films";
    const weeklyRank = Number(cols[idxRank] || 99);
    const title = cleanShowTitle(cols[idxTitle]?.trim() || "");
    const cumulativeWeeks = Number(cols[idxWeeks] || 1);

    if (!title || title.length < 2) continue;
    rawRows.push({ week, category, weeklyRank, title, cumulativeWeeks });
  }

  rawRows.sort((a, b) => a.weeklyRank - b.weeklyRank);
  const seen = new Set<string>();
  const deduped: NetflixCandidate[] = [];
  for (const row of rawRows) {
    const key = `${row.category}:${normalizeForMatch(row.title)}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(row);
    }
  }
  return { week: latestWeek, candidates: deduped.slice(0, 40) };
}

function parseCountriesTsvForRegion(
  tsv: string,
  iso2: string
): { week: string; candidates: NetflixCandidate[] } {
  const lines = tsv.split(/\r?\n/);
  if (lines.length < 2) return { week: "", candidates: [] };

  const header = lines[0].split("\t").map((h) => h.trim());
  const idxIso = header.indexOf("country_iso2");
  const idxWeek = header.indexOf("week");
  const idxCategory = header.indexOf("category");
  const idxRank = header.indexOf("weekly_rank");
  const idxTitle = header.indexOf("show_title");
  const idxWeeks = header.indexOf("cumulative_weeks_in_top_10");

  if (idxIso < 0 || idxWeek < 0 || idxCategory < 0 || idxRank < 0 || idxTitle < 0) {
    throw new Error("Unexpected Netflix countries TSV schema");
  }

  const targetIso = iso2.toUpperCase();
  let latestWeek = "";
  const rawRows: NetflixCandidate[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split("\t");
    if ((cols[idxIso]?.trim() || "").toUpperCase() !== targetIso) continue;

    const week = cols[idxWeek]?.trim() || "";
    if (!week) continue;

    if (week > latestWeek) {
      latestWeek = week;
      rawRows.length = 0;
    }
    if (week !== latestWeek) continue;

    const rawCat = cols[idxCategory]?.trim() || "";
    const category: "Films" | "TV" = rawCat.toLowerCase().includes("tv") ? "TV" : "Films";
    const weeklyRank = Number(cols[idxRank] || 99);
    const title = cleanShowTitle(cols[idxTitle]?.trim() || "");
    const cumulativeWeeks = Number(cols[idxWeeks] || 1);

    if (!title || title.length < 2) continue;
    rawRows.push({ week, category, weeklyRank, title, cumulativeWeeks });
  }

  rawRows.sort((a, b) => a.weeklyRank - b.weeklyRank);
  const seen = new Set<string>();
  const deduped: NetflixCandidate[] = [];
  for (const row of rawRows) {
    const key = `${row.category}:${normalizeForMatch(row.title)}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(row);
    }
  }
  return { week: latestWeek, candidates: deduped.slice(0, 20) };
}

function scoreTmdbSearchCandidate(
  r: Record<string, unknown>,
  candidate: NetflixCandidate,
  region: NetflixRegion
): number {
  const targetRaw = candidate.title.toLowerCase().trim();
  const targetNorm = normalizeForMatch(candidate.title);

  const origRaw = String(r.original_title || r.original_name || "").toLowerCase().trim();
  const locRaw = String(r.title || r.name || "").toLowerCase().trim();
  const origNorm = normalizeForMatch(origRaw);
  const locNorm = normalizeForMatch(locRaw);

  let score = 0;
  const exactRawMatch = origRaw === targetRaw || locRaw === targetRaw;
  const exactNormMatch = origNorm === targetNorm || locNorm === targetNorm;

  if (exactRawMatch) {
    score += 50;
  } else if (exactNormMatch) {
    score += 35;
  } else if (
    (targetNorm.length >= 3 && origNorm.includes(targetNorm)) ||
    (targetNorm.length >= 3 && locNorm.includes(targetNorm))
  ) {
    score += 10;
  }

  // Minimal tie-breaker only for Netflix VN when title match, year, and popularity are otherwise close
  const origLang = String(r.original_language || "").toLowerCase();
  if (region === "vn" && origLang === "vi" && exactNormMatch) {
    score += 4;
  }

  // Prefer recent releases since Netflix weekly Top 10 strongly skews current
  const relDate = String(r.release_date || r.first_air_date || "");
  const year = relDate ? parseInt(relDate.slice(0, 4), 10) : 0;
  const targetYear = parseInt(candidate.week.slice(0, 4), 10) || new Date().getFullYear();
  if (year > 0 && exactNormMatch) {
    const diff = targetYear - year;
    if (diff === 0) score += 16;
    else if (diff === 1) score += 10;
    else if (diff >= 2 && diff <= 3) score += 4;
    else if (diff > 10) score -= 4;
  }

  const popularity = Number(r.popularity || 0);
  const voteCount = Number(r.vote_count || 0);
  score += Math.min(popularity, 200) * 0.1;
  score += Math.min(Math.log10(voteCount + 1) * 3, 12);

  return score;
}

async function resolveTmdbCreditForCandidate(
  candidate: NetflixCandidate,
  region: NetflixRegion
): Promise<(TmdbMovieCredit & { _netflix: NetflixCandidate }) | null> {
  const isTv = candidate.category === "TV";
  const endpoint = isTv
    ? `/search/tv?query=${encodeURIComponent(candidate.title)}&language=vi-VN&page=1`
    : `/search/movie?query=${encodeURIComponent(candidate.title)}&language=vi-VN&page=1`;

  try {
    const res = await fetchTmdbEndpoint(endpoint, 0);
    const results = Array.isArray(res?.results) ? res.results : [];
    if (results.length === 0) return null;

    const scored = (results as Record<string, unknown>[])
      .map((r) => ({ r, score: scoreTmdbSearchCandidate(r, candidate, region) }))
      .sort((a, b) => b.score - a.score);
    const best = scored[0]?.r;

    if (!best?.id) return null;

    return {
      id: Number(best.id),
      title: String(best.title || best.name || candidate.title),
      original_title: String(best.original_title || best.original_name || candidate.title),
      release_date: String(best.release_date || best.first_air_date || ""),
      vote_average: Number(best.vote_average || 0),
      vote_count: Number(best.vote_count || 0),
      popularity: Number(best.popularity || 0),
      poster_path: best.poster_path ? String(best.poster_path) : null,
      backdrop_path: best.backdrop_path ? String(best.backdrop_path) : null,
      media_type: isTv ? "tv" : "movie",
      _netflix: candidate,
    };
  } catch {
    return null;
  }
}

async function buildSnapshot(
  region: NetflixRegion,
  week: string,
  candidates: NetflixCandidate[]
): Promise<NetflixTop10Snapshot> {
  const resolved: Array<TmdbMovieCredit & { _netflix: NetflixCandidate }> = [];
  const batchSize = 6;

  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map((candidate) => resolveTmdbCreditForCandidate(candidate, region))
    );
    for (const r of results) {
      if (r) resolved.push(r);
    }
  }

  const metaByTmdbId = new Map<number, NetflixCandidate>();
  for (const r of resolved) {
    if (!metaByTmdbId.has(r.id)) {
      metaByTmdbId.set(r.id, r._netflix);
    }
  }

  const matched = await matchTmdbMoviesWithSources(resolved, resolved.length, 6);

  const items: NetflixTop10Item[] = [];
  const seenSlugs = new Set<string>();
  for (const raw of matched) {
    const pruned = pruneMovieForClient(raw);
    const slug = String(pruned.slug || "").trim();
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const tmdbId = Number((raw as { tmdb?: { id?: number | string } })?.tmdb?.id || 0);
    const meta = metaByTmdbId.get(tmdbId);

    items.push({
      _id: pruned._id ? String(pruned._id) : undefined,
      name: String(pruned.name || pruned.title || ""),
      slug,
      origin_name: pruned.origin_name ? String(pruned.origin_name) : undefined,
      poster_url: pruned.poster_url ? String(pruned.poster_url) : undefined,
      thumb_url: pruned.thumb_url ? String(pruned.thumb_url) : undefined,
      year: pruned.year as number | string | undefined,
      quality: pruned.quality ? String(pruned.quality) : undefined,
      type: pruned.type ? String(pruned.type) : undefined,
      category: pruned.category as NetflixTop10Item["category"],
      country: pruned.country as NetflixTop10Item["country"],
      netflixRank: meta?.weeklyRank,
      netflixCategory: meta?.category,
      cumulativeWeeks: meta?.cumulativeWeeks,
    });
  }

  items.sort((a, b) => (a.netflixRank ?? 99) - (b.netflixRank ?? 99));

  return {
    region,
    week,
    updatedAt: new Date().toISOString(),
    items: items.slice(0, 20),
  };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const hasTmdbKey = Boolean(
    process.env.TMDB_API_KEY?.trim() || process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim()
  );
  if (!hasTmdbKey) {
    throw new Error("Missing TMDB_API_KEY (or NEXT_PUBLIC_TMDB_API_KEY)");
  }

  console.log("[sync-netflix-top10] Fetching official Netflix Tudum TSV files...");
  const [globalRes, countriesRes] = await Promise.all([
    fetch(NETFLIX_GLOBAL_TSV_URL, { headers: { "User-Agent": "Nanaflix-Sync/1.0" } }),
    fetch(NETFLIX_COUNTRIES_TSV_URL, { headers: { "User-Agent": "Nanaflix-Sync/1.0" } }),
  ]);

  if (!globalRes.ok) {
    throw new Error(`Global TSV fetch failed: HTTP ${globalRes.status}`);
  }
  if (!countriesRes.ok) {
    throw new Error(`Countries TSV fetch failed: HTTP ${countriesRes.status}`);
  }

  const [globalTsv, countriesTsv] = await Promise.all([
    globalRes.text(),
    countriesRes.text(),
  ]);

  const globalParsed = parseGlobalTsv(globalTsv);
  const vnParsed = parseCountriesTsvForRegion(countriesTsv, "VN");

  console.log(
    `[sync-netflix-top10] Parsed week=${vnParsed.week || globalParsed.week} | VN=${vnParsed.candidates.length} candidates | Global=${globalParsed.candidates.length} candidates`
  );

  const [vnSnapshot, globalSnapshot] = await Promise.all([
    buildSnapshot("vn", vnParsed.week, vnParsed.candidates),
    buildSnapshot("global", globalParsed.week, globalParsed.candidates),
  ]);

  console.log(
    `[sync-netflix-top10] Matched VN=${vnSnapshot.items.length} items | Global=${globalSnapshot.items.length} items`
  );

  if (dryRun) {
    console.log("[sync-netflix-top10] Dry run complete. Skipping Redis write.");
    return;
  }

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!redisUrl || !redisToken) {
    throw new Error("Missing UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN");
  }

  const redis = new Redis({ url: redisUrl, token: redisToken });
  let writes = 0;

  if (vnSnapshot.items.length > 0) {
    await redis.set(NETFLIX_TOP10_REDIS_KEYS.vn, vnSnapshot, {
      ex: NETFLIX_TOP10_TTL_SECONDS,
    });
    writes++;
    console.log(
      `[sync-netflix-top10] Wrote ${NETFLIX_TOP10_REDIS_KEYS.vn} (${vnSnapshot.items.length} items)`
    );
  } else {
    console.warn("[sync-netflix-top10] Skipping VN write: 0 matched items.");
  }

  if (globalSnapshot.items.length > 0) {
    await redis.set(NETFLIX_TOP10_REDIS_KEYS.global, globalSnapshot, {
      ex: NETFLIX_TOP10_TTL_SECONDS,
    });
    writes++;
    console.log(
      `[sync-netflix-top10] Wrote ${NETFLIX_TOP10_REDIS_KEYS.global} (${globalSnapshot.items.length} items)`
    );
  } else {
    console.warn("[sync-netflix-top10] Skipping Global write: 0 matched items.");
  }

  console.log(`[sync-netflix-top10] Done (${writes} Redis key(s) updated).`);
}

main().catch((err) => {
  console.error("[sync-netflix-top10] Failed:", err);
  process.exit(1);
});
