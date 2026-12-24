/**
 * Shared Google NMT translation helper (free dict-chrome-ex endpoint, POST primary + GET fallback).
 * Used by TMDb review translation API and TMDb movie overview fallback when Vietnamese synopsis is missing.
 */
export async function translateToVietnamese(text: string): Promise<string> {
  const cleanText = text.trim();
  if (!cleanText) return "";

  // Method 1: POST clients5 Chrome extension endpoint (no URL length limit, no captcha)
  try {
    const res = await fetch(
      "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=vi",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        },
        body: `q=${encodeURIComponent(cleanText)}`,
        signal: AbortSignal.timeout(8000),
      }
    );

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        if (Array.isArray(data[0]) && typeof data[0][0] === "string") {
          const joined = data
            .map((seg: unknown) =>
              Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""
            )
            .join("");
          if (joined.trim()) return joined.trim();
        }
        if (typeof data[0] === "string" && data[0].trim()) {
          return data[0].trim();
        }
      }
    }
  } catch (err) {
    console.warn(
      "[Translate] Primary clients5 POST failed, attempting GET fallback:",
      err
    );
  }

  // Method 2: GET clients5 fallback
  try {
    const getUrl = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=vi&q=${encodeURIComponent(
      cleanText.slice(0, 2000)
    )}`;
    const res = await fetch(getUrl, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const data = await res.json();
      if (
        Array.isArray(data) &&
        Array.isArray(data[0]) &&
        typeof data[0][0] === "string"
      ) {
        const joined = data
          .map((seg: unknown) =>
            Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""
          )
          .join("");
        if (joined.trim()) return joined.trim();
      }
    }
  } catch (err) {
    console.warn("[Translate] Secondary clients5 GET failed:", err);
  }

  throw new Error("Không thể kết nối đến máy chủ dịch thuật lúc này");
}
