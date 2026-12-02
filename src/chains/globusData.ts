// Globus, what the offer, market and suggest parsers share (issue #238, ADR 0012): the two hosts, the market id, prices and unit prices
// as the pages write them. Pure, no Obsidian, no network. Tests: tests/chains/globus.test.ts.

import { entities } from "../htmlText";
import { cleanText, unitPriceText } from "./common";

/** The chain's own site: markets, flyers (`pageitems.json`). */
export const HOST_WWW = "www.globus.de";
/** The product site: store list with postcodes, `suggest` for regular prices. */
export const HOST_PRODUKTE = "produkte.globus.de";
export const ORIGIN_WWW = `https://${HOST_WWW}`;
export const ORIGIN_PRODUKTE = `https://${HOST_PRODUKTE}`;

/** Text of a page as one plain line: entities decoded first (the flyer JSON writes `St&#x00fc;ck`), then tags and control characters gone. */
export const text = (value: unknown, max: number): string =>
  typeof value === "string" ? cleanText(entities(value), max) : "";

/** An article or product number as a chain writes it (digits); anything else is not an id. */
export const idText = (value: unknown): string => {
  const id = typeof value === "number" ? String(value) : text(value, 40);
  return /^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : "";
};

/**
 * A market id as the plugin stores it: `<code>/<slug>`. The code (three letters, "rie") names the flyer folder on www.globus.de, the slug
 * ("bochum") the store on produkte.globus.de; the two sites do not always agree on a slug, so both are kept. Only this shape is ever put
 * into an address (the note's text is the user's and may be edited).
 */
export const MARKET_ID = /^([a-z-]{3})\/([a-z0-9-]{2,60})$/;

export function parseMarketId(id: string | undefined): { code: string; slug: string } | null {
  const m = id ? MARKET_ID.exec(id.trim()) : null;
  return m ? { code: m[1], slug: m[2] } : null;
}

const AMOUNT = String.raw`\d{1,4}[.,]\d{2}`;
const PRICE_TEXT = new RegExp(String.raw`^\s*(?:(${AMOUNT})\**\s*€\s*)+$`);
const PRICE_PART = new RegExp(String.raw`(${AMOUNT})\**\s*€`, "g");

/**
 * A price as the flyer writes it: "1,99 €", "7.99 €", "29.99** €", and "7,77 €7,77 €" (the same price twice). The price in euros if the text is
 * nothing but such prices and they agree, else undefined; a plausibility check (`plausiblePrice`) is the caller's.
 */
export function euro(value: unknown): number | undefined {
  if (typeof value !== "string" || !PRICE_TEXT.test(value)) return undefined;
  const all = [...value.matchAll(PRICE_PART)].map((m) => Number(m[1].replace(",", ".")));
  return all.length > 0 && all.every((n) => n === all[0]) ? all[0] : undefined;
}

const SCALES: Record<string, string> = { "1 kg": "kg", "1 l": "l", "100 g": "100 g", "100 ml": "100 ml" };

/** "1 kg = 29.88" in the flyer's subtitle: the unit price as "29,88 EUR/kg"; other scales (pieces, metres) are not kept. */
export function flyerUnitPrice(subtitle: string): string | undefined {
  const m = /(\d+)\s*(kg|g|l|ml)\s*=\s*(\d{1,4}(?:[.,]\d{1,2})?)(?![\d.,])/i.exec(subtitle);
  const scale = m ? SCALES[`${m[1]} ${m[2].toLowerCase()}`] : undefined;
  const value = m ? Number(m[3].replace(",", ".")) : NaN;
  return scale && value > 0 && value <= 5000 ? unitPriceText(value, scale) : undefined;
}

/** "(19,95 € / 1 kg)" under a suggested product: the unit price as "19,95 EUR/kg"; other scales are not kept. */
export function suggestUnitPrice(value: string): string | undefined {
  const m = /(\d{1,4}[.,]\d{2})\s*€\s*\/\s*(\d+)\s*(kg|g|l|ml)(?![\p{L}])/iu.exec(value.replace(/\s+/g, " "));
  const scale = m ? SCALES[`${m[2]} ${m[3].toLowerCase()}`] : undefined;
  const n = m ? Number(m[1].replace(",", ".")) : NaN;
  return scale && n > 0 && n <= 5000 ? unitPriceText(n, scale) : undefined;
}
