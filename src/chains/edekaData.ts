// EDEKA, what the market search and the offer parser share (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)"): the host, the market id as
// the plugin stores it, the two addresses it asks and the price and unit price texts of the page. Pure, no Obsidian, no network. Tests: tests/chains/edeka.test.ts.

import { text, unitPriceText } from "./common";

export const HOST = "www.edeka.de";
export const ORIGIN = `https://${HOST}`;

/** The id of a market in its own address (`/maerkte/700101/`): digits only, some with a leading zero. Only this shape is ever put into an address. */
export const MARKET_ID = /^\d{4,8}$/;

/** The id if it is a market id, else undefined (the note's text is the user's and may be edited). */
export function parseMarketId(id: string | undefined): string | undefined {
  const t = id?.trim();
  return t && MARKET_ID.test(t) ? t : undefined;
}

/** The offer page of one market: one request, the same page a browser loads from the market's page. */
export const offersPath = (id: string): string => `/maerkte/${id}/angebote/`;

/** What the user types for the market search: letters, digits, spaces and a hyphen, at most 40 characters; "" when nothing usable is left. */
export function searchTerm(typed: string): string {
  return typed
    .replace(/[^\p{L}\p{N} -]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();
}

/** The address of the market search for a term (the page the site's own search form leads to). */
export const searchPath = (term: string): string => `/maerkte/suche/?suchbegriff=${encodeURIComponent(term)}`;

/** "0.69€", "2,49 €": a euro amount as the page writes it; undefined when it is no amount of one or two decimals. */
export function euroAmount(value: string | undefined): number | undefined {
  const m = /^\s*(\d{1,4})[.,](\d{2})\s*€?\s*$/.exec(value ?? "");
  return m ? Number(`${m[1]}.${m[2]}`) : undefined;
}

const SCALES: Record<string, string> = { "1 kg": "kg", "1 l": "l", "100 g": "100 g", "100 ml": "100 ml" };

/**
 * The unit price of a line such as "Grundpreis: 1kg = € 7,92" or "1 L = 2,50": "7,92 EUR/kg". A range ("2,50 - 3,00"), several prices ("1 kg = 3,00 / 1 L =
 * 2,00") and other scales (washes, pieces) give undefined: a unit price only cross-checks the pack, a guess would do harm.
 */
export function baseUnitPrice(line: string): string | undefined {
  const t = line.replace(/\s+/g, " ").replace(/€/g, " ").trim();
  const m = /(\d+)\s*(kg|g|l|ml)\s*=\s*(\d{1,4}[.,]\d{2})(?![\d.,])(.*)$/i.exec(t);
  if (!m || /[-/=]/.test(m[4])) return undefined;
  const scale = SCALES[`${m[1]} ${m[2].toLowerCase()}`];
  const value = Number(m[3].replace(",", "."));
  return scale && value > 0 && value <= 5000 ? unitPriceText(value, scale) : undefined;
}

/** "30.11.2026" as the ISO day "2026-11-30" (the caller checks it with `isoDay`). */
export function germanDay(value: string | undefined): string | undefined {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/.exec(value ?? "");
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : undefined;
}

/** A pack text of at most `max` characters: a longer one keeps its end at a word boundary, because the pack stands last ("versch. Sorten, 4 x 20 g"). */
export function packText(value: string | undefined, max: number): string {
  const t = text(value, 400);
  if (t.length <= max) return t;
  const tail = t.slice(-max);
  const space = tail.indexOf(" ");
  return space > 0 ? tail.slice(space + 1).trim() : tail.trim();
}
