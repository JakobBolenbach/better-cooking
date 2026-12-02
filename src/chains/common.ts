// Helpers every chain parser needs for text from a retailer's page (untrusted, issue #238, ADR 0012 "Errors"): plain text with a cap,
// plausible prices, ISO days, and cutting embedded JSON out of an HTML page. Pure, no Obsidian, no network. Tests: tests/chains/common.test.ts.

export const MAX_TITLE = 120;
export const MAX_BRAND = 60;
export const MAX_SIZE_TEXT = 60;

/** Prices above this (euros) or at or below 0 are implausible; more than 10 % of them in a page means the page changed. */
export const MAX_PRICE = 500;

/** Control characters, zero-width and bidirectional marks as spaces (they can hide or reorder text in a note). */
function stripInvisible(text: string): string {
  let out = "";
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    const hidden =
      c < 0x20 ||
      (c >= 0x7f && c <= 0x9f) ||
      (c >= 0x200b && c <= 0x200f) ||
      (c >= 0x2028 && c <= 0x202e) ||
      (c >= 0x2066 && c <= 0x2069) ||
      c === 0xfeff;
    out += hidden ? " " : ch;
  }
  return out;
}

/** Text from a page as one plain line: tags, control characters and line breaks gone, spaces folded, cut at `max`; "" if nothing is left. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return stripInvisible(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** A price in euros: a finite number above 0 and up to MAX_PRICE, rounded to cents; undefined otherwise. Strings are not accepted. */
export function plausiblePrice(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > MAX_PRICE) return undefined;
  return Math.round(value * 100) / 100;
}

/** A deposit or similar small amount: 0 is allowed and means none (undefined). */
export function plausibleDeposit(value: unknown): number | undefined {
  return plausiblePrice(value);
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The day if it is a real ISO date ("2026-12-01"), else undefined (no "2026-02-31"). */
export function isoDay(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const m = ISO_DAY.exec(value);
  if (!m) return undefined;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? value : undefined;
}

/** The first `<script id="..."...>` block with this id, as text; null if there is none. Linear, no backtracking on page size. */
export function scriptById(html: string, id: string): string | null {
  const open = html.indexOf(`id="${id}"`);
  if (open < 0) return null;
  const start = html.indexOf(">", open);
  if (start < 0) return null;
  const end = html.indexOf("</script>", start);
  return end < 0 ? null : html.slice(start + 1, end);
}

/** JSON.parse that returns undefined instead of throwing. */
export function parseJson(text: string | null | undefined): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The JSON of every `<script type="application/ld+json">` block of a page that parses, in page order. */
export function ldJsonBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  const marker = "application/ld+json";
  let at = 0;
  for (;;) {
    const tag = html.indexOf(marker, at);
    if (tag < 0) break;
    const start = html.indexOf(">", tag);
    const end = start < 0 ? -1 : html.indexOf("</script>", start);
    if (end < 0) break;
    const json = parseJson(html.slice(start + 1, end));
    if (json !== undefined) out.push(json);
    at = end + 9;
  }
  return out;
}

/** An object's field as a record, or undefined (for walking parsed JSON without casts). */
export const asRecord = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;

/** The epoch seconds as an ISO day in Europe/Berlin, or undefined. */
export function berlinDay(epochSeconds: unknown): string | undefined {
  if (typeof epochSeconds !== "number" || !Number.isFinite(epochSeconds)) return undefined;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(epochSeconds * 1000));
  return isoDay(parts);
}

/** A euro amount as a unit price text the retailer's format: 2.22 and "kg" give "2,22 EUR/kg". */
export const unitPriceText = (value: number, scale: string): string =>
  `${value.toFixed(2).replace(".", ",")} EUR/${scale}`;
