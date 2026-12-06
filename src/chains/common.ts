// Helpers every chain parser needs for text from a retailer's page (untrusted, issue #238, ADR 0012 "Errors"): plain text with a cap,
// plausible prices, ISO days, and reading embedded JSON of an HTML page (re-exported). Pure, no Obsidian, no network. Tests: tests/chains/common.test.ts.

import { buyNames } from "../buyName";
import { entities } from "../htmlText";
import { isObject, jsonLdBlocks } from "../schemaorg";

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

/** Text of a page as one plain line: entities decoded first (a page or flyer JSON writes `St&#x00fc;ck`, `&euro;`), then tags and control characters gone. */
export const text = (value: unknown, max: number): string =>
  typeof value === "string" ? cleanText(entities(value), max) : "";

const MAX_TERM = 60;

/** The search words of a list item (Globus, REWE): its buy name (no brackets, no commas, no alternative, no preparation words), at most MAX_TERM characters; "" if nothing is left. */
export function searchTerm(name: string): string {
  return text(buyNames(name.replace(/\([^)]*\)|\[[^\]]*\]/g, " "), false)[0] ?? "", MAX_TERM);
}

/** A price in euros: a finite number above 0 and up to MAX_PRICE, rounded to cents; undefined otherwise. Strings are not accepted. */
export function plausiblePrice(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > MAX_PRICE) return undefined;
  return Math.round(value * 100) / 100;
}

/** A deposit: the same rule as a price (0 or nothing means none, undefined). */
export const plausibleDeposit = plausiblePrice;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The day if it is a real ISO date ("2026-12-01"), else undefined (no "2026-02-31"). */
export function isoDay(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const m = ISO_DAY.exec(value);
  if (!m) return undefined;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? value : undefined;
}

// One implementation of the page-data helpers for the whole plugin: JSON in a script tag and JSON-LD blocks (src/socialText.ts,
// src/schemaorg.ts), and the record check, re-exported under the names the chain parsers use.
export { jsonLdBlocks as ldJsonBlocks } from "../schemaorg";
export { scriptJson } from "../socialText";

/** The value as a record, or undefined (for walking parsed JSON without casts). */
export const asRecord = (v: unknown): Record<string, unknown> | undefined => (isObject(v) ? v : undefined);

/** The schema.org Product of a page (a block, a list of blocks or an `@graph`). */
export function ldProduct(html: string): Record<string, unknown> | undefined {
  const find = (node: unknown): Record<string, unknown> | undefined => {
    if (Array.isArray(node)) return node.map(find).find((n) => n);
    const r = asRecord(node);
    if (!r) return undefined;
    if (r["@type"] === "Product") return r;
    return find(r["@graph"]);
  };
  return jsonLdBlocks(html)
    .map(find)
    .find((n) => n);
}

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

/**
 * Offer blocks and categories that are not food, by the title or name a page gives them ("Damenmode", "drogerie-und-haushalt"): their
 * products are dropped (ADR 0012 "Food only"). A name not listed here counts as food, so a page's own food/non-food tag can only add to
 * this list, never clear it (a retailer's tag is wrong in both directions, issue #238).
 */
const NON_FOOD_BLOCKS =
  /pflanz|haushalt|kosmetik|drogerie|mode$|spielzeug|kinderwelt|basteln|schlafzimmer|wohnen|^k(?:ü|ue)che$|kochen-und-backen|deko\b|dekoration|feuerwerk|heimwerk|baumarkt|multimedia|alltagshelfer|geschenk(?:artikel|set)|^kleine geschenke$|kfz|haustier|tierbedarf|wildtier|festtafel|garten|werkzeug|elektro|^sport|sport-und|^auto(?![a-z])|^partyspass|partyzubeh/i;

export const isNonFoodBlock = (name: string): boolean => NON_FOOD_BLOCKS.test(name);

const SCALES: Record<string, string> = { "1 kg": "kg", "1 l": "l", "100 g": "100 g", "100 ml": "100 ml" };

/** Unit prices above this (euros per scale) are implausible. */
const MAX_UNIT_PRICE = 5000;

/**
 * A unit price from "<count> <unit> = <amount>" as the chains write it ("1 kg", 4.37 gives "4,37 EUR/kg"). Only the scales 1 kg, 1 l, 100 g and
 * 100 ml are kept (pieces, metres and washes are not); undefined for another scale or an implausible amount. A unit price only cross-checks the
 * pack, so a guess would do harm.
 */
export function scaledUnitPrice(count: string, unit: string, amount: number): string | undefined {
  const scale = SCALES[`${count} ${unit.toLowerCase()}`];
  return scale && amount > 0 && amount <= MAX_UNIT_PRICE ? unitPriceText(amount, scale) : undefined;
}

/** "30.11.2026" (or "5.1.2026") as the ISO day "2026-11-30"; undefined when it is not that shape or not a real day. */
export function germanDay(value: string | undefined): string | undefined {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/.exec(value ?? "");
  return m ? isoDay(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`) : undefined;
}

const COMMA_AMOUNT = /^(\d{1,3}(?:\.\d{3})*|\d{1,4}),(\d{2})$/;
const DOT_AMOUNT = /^(\d{1,4})\.(\d{2})$/;

/**
 * A euro amount of one price text: "5,49", "1.234,50" (German) or, unless `allowDot` is false, "0.69" (a dot as decimal point), with two decimals and, when `requireSign`, a
 * trailing "€"; undefined for anything else (a range, a word, one decimal). The plausibility check (`plausiblePrice`) is the caller's.
 */
export function euroAmount(value: string | undefined, requireSign = false, allowDot = true): number | undefined {
  const m = /^\s*(\S+?)\s*(€?)\s*$/.exec(value ?? "");
  if (!m || (requireSign && !m[2])) return undefined;
  const a = COMMA_AMOUNT.exec(m[1]) ?? (allowDot ? DOT_AMOUNT.exec(m[1]) : null);
  return a ? Number(`${a[1].replace(/\./g, "")}.${a[2]}`) : undefined;
}
