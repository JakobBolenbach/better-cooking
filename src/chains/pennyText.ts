// Penny, small readers for the texts of the pages (issue #238, ADR 0012): price strings with footnote marks, the size and unit price of
// a description ("je 90 g (1 kg = 16.56)"), the ISO week of a day. Pure, no Obsidian, no network. Tests: tests/chains/penny.test.ts.

import { plausiblePrice, unitPriceText as formatUnitPrice } from "./common";

/** Footnote marks Penny puts behind prices and names ("4.99²", "Nutella*"): superscript digits, asterisk, dagger. */
const FOOTNOTE = /[²³¹⁰⁴-⁹*\u2020\u2021\s]+$/u;

/**
 * A price string of the page as euros: "4.99", "1,49", "4.99²", " 0.99 ". Footnote marks at the end are dropped; anything else around the
 * number, a thousands separator or a third decimal makes the string unusable (undefined). Numbers pass `plausiblePrice`.
 */
export function priceText(value: unknown): number | undefined {
  if (typeof value === "number") return plausiblePrice(value);
  if (typeof value !== "string" || value.length > 20) return undefined;
  const t = value.trim().replace(FOOTNOTE, "");
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(t);
  return m ? plausiblePrice(Number(`${m[1]}.${m[2] ?? "0"}`)) : undefined;
}

export interface Description {
  /** The pack as the page writes it ("je 90 g"), without the unit price. */
  size: string;
  /** The unit price in the retailer's own form ("16,56 EUR/kg"), when the text has one in kg or l. */
  unit?: string;
}

/** "(1 kg = 16.56)" at the end of a description or of a base price. The page sometimes writes a capital I for the l. */
const UNIT = /\(\s*1\s*(kg|l|I)\s*=\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*\)\s*$/i;

/** The page sometimes writes a capital I for the l ("je 0,2 I"): a lone I behind a number is the unit. */
const litre = (size: string): string => size.replace(/(\d)\s*I(?![\p{L}\d])/gu, "$1 l");

/** Splits "je 90 g (1 kg = 16.56)" into the pack and the unit price. A text without a recognisable unit price is the pack. */
export function readDescription(text: string): Description {
  const m = UNIT.exec(text);
  if (!m) return { size: litre(text.trim()) };
  const value = plausiblePrice(Number(m[2].replace(",", ".")));
  const scale = m[1].toLowerCase() === "kg" ? "kg" : "l";
  return { size: litre(text.slice(0, m.index).trim()), ...(value ? { unit: formatUnitPrice(value, scale) } : {}) };
}

/** The unit price of a base price text ("(1 kg = 6.05)"), or undefined. */
export const baseUnit = (text: unknown): string | undefined =>
  typeof text === "string" ? readDescription(text).unit : undefined;

const DAY_MS = 86_400_000;

/** The ISO week of an ISO day as Penny writes it in addresses ("2026-49"); undefined for a text that is no day. */
export function isoWeek(day: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return undefined;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return undefined;
  // The Thursday of this week decides the year; the week is the count of Thursdays since the first one.
  const thursday = new Date(t + (3 - ((d.getUTCDay() + 6) % 7)) * DAY_MS);
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday.getTime() - jan1) / (7 * DAY_MS)) + 1;
  return `${thursday.getUTCFullYear()}-${String(week).padStart(2, "0")}`;
}

/** The ISO day `n` days after `day`. */
export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Soft hyphens inside words ("Schoko\u00adlade") and other invisible marks out of a name, so that it matches as one word. */
export const withoutSoftHyphens = (s: string): string => s.replace(/[\u00ad\u200b-\u200d\u2060]/g, "");
