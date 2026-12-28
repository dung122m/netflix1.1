import { calculateDamerauLevenshteinSimilarity } from "./stringUtils";

/**
 * Search relevance evaluation and matching helpers.
 */

export function cleanNormalizedForMatch(str: string): string {
  return (str || "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type TitleEvidence = { score: number; matched: boolean };

export function getTitleEvidence(
  movie: { name?: unknown; title?: unknown; origin_name?: unknown; slug?: unknown },
  query: string
): TitleEvidence {
  const cleanQuery = cleanNormalizedForMatch(query);
  if (!cleanQuery) return { score: 0, matched: false };

  const name = cleanNormalizedForMatch(String(movie.name || movie.title || ""));
  const original = cleanNormalizedForMatch(String(movie.origin_name || ""));
  const slug = cleanNormalizedForMatch(String(movie.slug || ""));
  const slugQuery = cleanQuery.replace(/\s+/g, "-");

  if (name === cleanQuery || original === cleanQuery || slug === cleanQuery || slug === slugQuery) {
    return { score: 100, matched: true };
  }

  const escapedCleanQuery = cleanQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const startsWithWordRegex = new RegExp(`^${escapedCleanQuery}(?:$|\\s)`, "i");
  const startsWithSlugRegex = new RegExp(`^${slugQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|-)`, "i");
  if (startsWithWordRegex.test(name) || startsWithWordRegex.test(original) || startsWithSlugRegex.test(slug)) {
    return { score: 85, matched: true };
  }

  const phrasePattern = new RegExp(
    `(?:^|\\s)${cleanQuery.split(" ").map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\\\$&")).join("\\\\s+")}(?=$|\\s)`
  );
  if (phrasePattern.test(name) || phrasePattern.test(original) || phrasePattern.test(slug)) {
    return { score: 70, matched: true };
  }

  return { score: 0, matched: false };
}

export interface SearchRelevanceResult {
  score: number;
  matchType: "title" | "actor" | "content";
  matchSnippet?: string;
}

export function evaluateSearchRelevance(
  movie: { name?: unknown; title?: unknown; origin_name?: unknown; slug?: unknown; content?: unknown; description?: unknown },
  query: string
): SearchRelevanceResult {
  if (!query || !query.trim()) return { score: 100, matchType: "title" };
  const rawKw = query.trim().toLowerCase();
  const normKw = cleanNormalizedForMatch(query);
  if (!normKw) return { score: 0, matchType: "title" };

  const rawTitle = String(movie.name || movie.title || "").trim().toLowerCase();
  const rawOrig = String(movie.origin_name || "").trim().toLowerCase();
  const slug = String(movie.slug || "").trim().toLowerCase();

  const normTitle = cleanNormalizedForMatch(rawTitle);
  const normOrig = cleanNormalizedForMatch(rawOrig);
  const normSlug = slug.replace(/-/g, " ");

  const escapedNormKw = normKw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedRawKw = rawKw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const userHasDiacritics = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(query);

  // 1. EXACT FULL MATCH
  const slugKw = normKw.replace(/\s+/g, "-");
  if (rawTitle === rawKw || rawOrig === rawKw || slug === slugKw) {
    return { score: 100, matchType: "title" };
  }
  if (!userHasDiacritics && (normTitle === normKw || normOrig === normKw || normSlug === normKw)) {
    return { score: 95, matchType: "title" };
  }

  // 2. STARTS WITH FULL PHRASE (hỗ trợ dấu phân cách tiêu đề như ':', '-', '(' và tiền tố khi đang gõ dở có dấu)
  const startsWithRawRegex = new RegExp(`^${escapedRawKw}(?:$|[\\s:,\\-–—/(\\[])`, "i");
  if (startsWithRawRegex.test(rawTitle) || startsWithRawRegex.test(rawOrig)) {
    return { score: 90, matchType: "title" };
  }
  const kwWords = rawKw.split(/\s+/).filter((w) => w.length > 0);
  const isDiacriticLivePrefix =
    userHasDiacritics &&
    kwWords.length >= 2 &&
    kwWords[kwWords.length - 1].length <= 2;
  if (isDiacriticLivePrefix && (rawTitle.startsWith(rawKw) || rawOrig.startsWith(rawKw))) {
    return { score: 88, matchType: "title" };
  }
  if (!userHasDiacritics) {
    const startsWithNormRegex = new RegExp(`^${escapedNormKw}(?:$|\\s)`, "i");
    if (startsWithNormRegex.test(normTitle) || startsWithNormRegex.test(normOrig) || startsWithNormRegex.test(normSlug)) {
      return { score: 85, matchType: "title" };
    }
  }

  // 3. CONTAINS FULL PHRASE
  const containsRawRegex = new RegExp(`(?:^|[\\s:,\\-–—/(\\[])` + escapedRawKw + `(?:$|[\\s:,\\-–—/)\\]])`, "i");
  const containsNormRegex = new RegExp(`(?:^|\\s)${escapedNormKw}(?:$|\\s)`, "i");
  if (containsRawRegex.test(rawTitle) || containsRawRegex.test(rawOrig)) {
    return { score: 85, matchType: "title" };
  }
  if (isDiacriticLivePrefix) {
    const containsPrefixRawRegex = new RegExp(`(?:^|\\s)${escapedRawKw}`, "i");
    if (containsPrefixRawRegex.test(rawTitle) || containsPrefixRawRegex.test(rawOrig)) {
      return { score: 82, matchType: "title" };
    }
  }
  if (!userHasDiacritics) {
    if (containsNormRegex.test(normTitle) || containsNormRegex.test(normOrig) || containsNormRegex.test(normSlug)) {
      return { score: 80, matchType: "title" };
    }
  }

  // 4. DIACRITIC-AWARE MULTI-WORD / SINGLE-WORD MATCHING
  if (userHasDiacritics) {
    if (kwWords.length > 1) {
      const titleTokens = rawTitle.split(/[^\w\u00C0-\u1EF9]+/).filter(Boolean);
      const origTokens = rawOrig.split(/[^\w\u00C0-\u1EF9]+/).filter(Boolean);
      const allTokens = new Set([...titleTokens, ...origTokens]);

      const allWordsPresent = kwWords.every((qw) => allTokens.has(qw));
      if (allWordsPresent) return { score: 75, matchType: "title" };

      const lastWord = kwWords[kwWords.length - 1];
      if (lastWord.length <= 2) {
        const leadingMatch = kwWords.slice(0, -1).every((qw) => allTokens.has(qw));
        const hasLastPrefix = Array.from(allTokens).some((tok) => tok.startsWith(lastWord));
        if (leadingMatch && hasLastPrefix) return { score: 70, matchType: "title" };
      }
    } else {
      const singleWordRegex = new RegExp(`(?:^|\\s)${escapedRawKw}(?:$|\\s)`, "i");
      if (singleWordRegex.test(rawTitle) || singleWordRegex.test(rawOrig)) {
        return { score: 75, matchType: "title" };
      }
    }
  } else {
    // 5. UNACCENTED TOKEN MATCH (giữ lại chữ số phần phim như "2", "3", "7" và token đơn khi cụm ngắn <= 2 từ)
    const allNormWords = normKw.split(/\s+/).filter(Boolean);
    const normKwTokens = allNormWords.filter(
      (w) => w.length > 1 || /^\d+$/.test(w) || allNormWords.length <= 2
    );

    const isFuzzyTokenMatch = (queryTok: string, candidateTokens: string[]): boolean => {
      if (queryTok.length < 4) return false;
      for (const ct of candidateTokens) {
        if (ct.length < 4) continue;
        if (ct.startsWith(queryTok)) return true;
        if (
          Math.abs(ct.length - queryTok.length) <= 2 &&
          calculateDamerauLevenshteinSimilarity(queryTok, ct) >= 0.75
        ) {
          return true;
        }
      }
      return false;
    };

    if (normKwTokens.length > 1) {
      const titleTokArr = normTitle.split(/\s+/).filter(Boolean);
      const origTokArr = normOrig.split(/\s+/).filter(Boolean);
      const slugTokArr = normSlug.split(/\s+/).filter(Boolean);
      const allCandTokensSet = new Set([...titleTokArr, ...origTokArr, ...slugTokArr]);
      const allCandTokensArr = Array.from(allCandTokensSet);

      let exactMatchedCount = 0;
      let fuzzyMatchedCount = 0;
      for (const tok of normKwTokens) {
        if (allCandTokensSet.has(tok)) {
          exactMatchedCount++;
        } else if (isFuzzyTokenMatch(tok, allCandTokensArr)) {
          fuzzyMatchedCount++;
        }
      }

      const totalMatched = exactMatchedCount + fuzzyMatchedCount;
      if (exactMatchedCount === normKwTokens.length) {
        return { score: 65, matchType: "title" };
      }
      if (totalMatched === normKwTokens.length) {
        return { score: 55, matchType: "title" };
      }
      if (totalMatched / normKwTokens.length >= 0.75) {
        return { score: 45, matchType: "title" };
      }
    } else if (normKwTokens.length === 1) {
      // 6. SINGLE-WORD UNACCENTED SEARCH
      const singleWord = normKwTokens[0];
      const wordRegex = new RegExp(`(?:^|\\s)${singleWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|\\s)`, "i");
      if (wordRegex.test(normTitle) || wordRegex.test(normOrig) || wordRegex.test(normSlug)) {
        return { score: 70, matchType: "title" };
      }
      if (singleWord.length >= 4) {
        const allCandTokensArr = Array.from(
          new Set([
            ...normTitle.split(/\s+/).filter(Boolean),
            ...normOrig.split(/\s+/).filter(Boolean),
            ...normSlug.split(/\s+/).filter(Boolean),
          ])
        );
        if (isFuzzyTokenMatch(singleWord, allCandTokensArr)) {
          return { score: 52, matchType: "title" };
        }
      }
    }
  }

  // 7. CONTENT / SYNOPSIS MATCH (giữ nghiêm ngặt dấu tiếng Việt khi người dùng gõ có dấu)
  const rawDesc = String(movie.content || movie.description || "").trim().toLowerCase();
  if (rawDesc) {
    if (userHasDiacritics) {
      if (containsRawRegex.test(rawDesc)) {
        return { score: 30, matchType: "content" };
      }
    } else {
      const desc = cleanNormalizedForMatch(rawDesc);
      if (desc && containsNormRegex.test(desc)) {
        return { score: 30, matchType: "content" };
      }
    }
  }

  return { score: 0, matchType: "title" };
}
