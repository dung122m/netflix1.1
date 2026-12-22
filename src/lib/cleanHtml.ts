/**
 * Tiện ích giải mã thực thể HTML và làm sạch văn bản phim trên toàn hệ thống
 */

const HTML_ENTITY_MAP: Record<string, string> = {
  "&nbsp;": " ",
  "&#160;": " ",
  "&amp;": "&",
  "&#38;": "&",
  "&quot;": '"',
  "&#34;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&#039;": "'",
  "&lt;": "<",
  "&#60;": "<",
  "&gt;": ">",
  "&#62;": ">",
  "&ndash;": "–",
  "&#8211;": "–",
  "&mdash;": "—",
  "&#8212;": "—",
  "&hellip;": "…",
  "&#8230;": "…",
  "&ldquo;": '"',
  "&#8220;": '"',
  "&rdquo;": '"',
  "&#8221;": '"',
  "&lsquo;": "'",
  "&#8216;": "'",
  "&rsquo;": "'",
  "&#8217;": "'",
  "&trade;": "™",
  "&#8482;": "™",
  "&copy;": "©",
  "&#169;": "©",
  "&reg;": "®",
  "&#174;": "®",
};

const HTML_ENTITY_REGEX = new RegExp(Object.keys(HTML_ENTITY_MAP).join("|"), "gi");

function decodeHtmlEntities(input: string): string {
  let str = input
    .replace(/&nbsp;\s*-\s*&nbsp;/gi, " - ")
    .replace(HTML_ENTITY_REGEX, (match) => HTML_ENTITY_MAP[match.toLowerCase()] ?? match);

  str = str.replace(/&#(\d+);/g, (_, dec) => {
    try {
      const code = parseInt(dec, 10);
      return code > 0 ? String.fromCharCode(code) : "";
    } catch {
      return "";
    }
  });

  str = str.replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    try {
      const code = parseInt(hex, 16);
      return code > 0 ? String.fromCharCode(code) : "";
    } catch {
      return "";
    }
  });

  return str;
}

/**
 * Giải mã HTML Entities và lọc sạch thẻ HTML (kể cả thẻ bị encode dạng &lt;p&gt; hoặc double-encoded)
 */
export function cleanHtmlText(rawText: string | null | undefined): string {
  if (!rawText) return "";
  let str = String(rawText);

  // Chạy 2 vòng (strip HTML -> decode entities -> strip HTML) để triệt tiêu cả thẻ bọc &lt;p&gt; lẫn double-encoded &amp;lt;p&amp;gt;
  for (let pass = 0; pass < 2; pass++) {
    str = str
      .replace(/<\/?[a-zA-Z!?][^>]*>/g, " ")
      .replace(/<\/?[a-zA-Z!?][^>]*$/g, "");
    str = decodeHtmlEntities(str);
  }

  // Lọc thẻ HTML lần cuối sau khi giải mã xong ở vòng cuối
  str = str
    .replace(/<\/?[a-zA-Z!?][^>]*>/g, " ")
    .replace(/<\/?[a-zA-Z!?][^>]*$/g, "");

  // Thay thế ký tự non-breaking space Unicode (\u00A0, \u200B...) thành khoảng trắng thông thường
  str = str.replace(/[\u00A0\u1680\u180E\u2000-\u200B\u202F\u205F\u3000\uFEFF]/g, " ");

  // Chuẩn hóa khoảng trắng & dấu ngắt câu
  str = str
    .replace(/\s+/g, " ")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim();

  return str;
}
