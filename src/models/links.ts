/**
 * Safety helpers for anything that came from the City's API and ends up in
 * the page: links must point at the City's ActiveNet site, and notices are
 * shown as plain text only.
 */

/** Returns the URL if it is https on *.activecommunities.com, otherwise null. */
export function safeCityUrl(value: unknown): string | null {
  const url = typeof value === "string" ? safeWebUrl(value) : null;
  if (!url) return null;
  const host = new URL(url).hostname; // already lower case
  return host === "activecommunities.com" || host.endsWith(".activecommunities.com") ? url : null;
}

/** Returns the URL if it is a plain https link (no login, no port), otherwise null. */
export function safeWebUrl(value: string): string | null {
  if (value.length > 2000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  ndash: "–",
  mdash: "—",
};

function decodeEntity(entity: string, name: string): string {
  if (name.startsWith("#")) {
    const code =
      name[1] === "x" || name[1] === "X"
        ? parseInt(name.slice(2), 16)
        : parseInt(name.slice(1), 10);
    // Never one of noticeToLines' markers ("&#57344;"), or text could fake a kept link.
    if (code === 0x2029 || (code >= 0xe000 && code <= 0xe002)) return " ";
    return Number.isInteger(code) &&
      code > 0 &&
      code <= 0x10ffff &&
      (code < 0xd800 || code > 0xdfff)
      ? String.fromCodePoint(code)
      : entity;
  }
  return ENTITIES[name.toLowerCase()] ?? entity;
}

/**
 * Turns a City notice (sometimes HTML, e.g. "<div>This activity is full…</div>")
 * into plain text. The result is rendered as text, never as markup.
 */
export function noticeToText(value: unknown): string {
  return noticeToLines(value).join(" ");
}

// Characters the City's text won't hold (stripped from it first), so they can mark
// where a block tag was (its own newlines stay spaces) and where a kept link is.
const BREAK = "\u2029";
const LINK_START = "\ue000";
const LINK_HREF = "\ue001";
const LINK_END = "\ue002";
const LINK = /\ue000([^\ue001]*)\ue001([^\ue002]*)\ue002/g;

const BLOCK_TAG = /<br\s*\/?>|<\/?(p|div|li|h\d)\b[^>]*>/gi;

const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeEntity);

/**
 * A City notice as its lines of plain text, one per block ("<div>", "<br>", "<p>"…),
 * blank lines dropped: a description keeps its paragraphs and "• " bullets. With
 * `keepLinks`, an https link stays, marked in the text: read a line with `lineParts`.
 */
export function noticeToLines(value: unknown, keepLinks = false): string[] {
  if (typeof value !== "string") return [];
  let text = value.replace(/[\u2029\ue000-\ue002]/g, " ");
  if (keepLinks) {
    text = text.replace(
      /<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi,
      (link, _quote, href: string, inner: string) => {
        const url = safeWebUrl(decodeEntities(href));
        // A link's words stay on one line, so a "<br>" inside can't split its markers.
        const words = inner.replace(BLOCK_TAG, " ");
        return url ? `${LINK_START}${words}${LINK_HREF}${url}${LINK_END}` : inner;
      },
    );
  }
  // Until nothing changes, so no pass can leave a new tag behind. Each pass
  // only shortens the text, so this ends.
  let before;
  do {
    before = text;
    text = text
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
      // A block tag, opening or closing, is a break: "CC<div>Program runs" mustn't become "CCProgram".
      .replace(BLOCK_TAG, BREAK)
      .replace(/<[^>]*>/g, "");
  } while (text !== before);
  // A tag start with no ">" after it ("Hi <script") survives the loop; a plain "a < b" stays.
  text = text.replace(/<(?=[a-z/!?])/gi, "");
  // Entities last, so an escaped "&lt;b&gt;" stays the text "<b>".
  return decodeEntities(text)
    .split(BREAK)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** A line from `noticeToLines(…, true)` as text and links, in order. */
export function lineParts(line: string): { text: string; href?: string }[] {
  const parts: { text: string; href?: string }[] = [];
  let at = 0;
  for (const match of line.matchAll(LINK)) {
    if (match.index > at) parts.push({ text: line.slice(at, match.index) });
    // The words as written, spaces and all ("Read<a> the guide </a>now"); the URL if there are none.
    parts.push({ text: match[1].trim() ? match[1] : match[2], href: match[2] });
    at = match.index + match[0].length;
  }
  if (at < line.length) parts.push({ text: line.slice(at) });
  return parts;
}

/** Text that may hold kept links, as plain text on one line (a page's meta description). */
export const plainText = (text: string): string =>
  lineParts(text.replaceAll("\n", " "))
    .map((part) => part.text)
    .join("");
