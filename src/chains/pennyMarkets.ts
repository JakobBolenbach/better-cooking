// Penny, the market list (issue #238, ADR 0012 "Markets"): GET /.rest/market is one JSON array of all markets (about 4 MB, read on the user's "Find stores" and, to check a
// store's region, before a fetch run that has offers due, once per run). A market gives its id (`wwIdent`) and its selling region (`sellingRegion`), which goes into the address of the
// offers page. Only those fields, the address for the label and the coordinates (`latitude`, `longitude`, strings of 5 decimals; for the radius search, ADR 0012 D5) are kept (no opening hours, images). Pure. Tests: tests/chains/penny.test.ts.

import { asRecord, cleanText } from "./common";
import { marketCoords } from "./marketCoords";
import type { Market } from "./types";

/** More entries than this in the list are not read (the real list has about 2100). */
const MAX_MARKETS = 6000;
export const MARKET_ID = /^\d{3,10}$/;
const ZIP = /^\d{5}$/;
/** A selling region such as "12A-03-45": it is put into an address, so nothing else is accepted. */
export const REGION = /^[A-Za-z0-9]{1,6}(?:-[A-Za-z0-9]{1,6}){0,3}$/;

/** The markets of the list's text; null when it is not a list with at least one valid market (the list changed). */
export function parseMarkets(text: string): Market[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const out: Market[] = [];
  const ids = new Set<string>();
  for (const entry of data.slice(0, MAX_MARKETS)) {
    const m = asRecord(entry);
    if (!m) continue;
    const id = typeof m.wwIdent === "string" ? m.wwIdent.trim() : "";
    const region = typeof m.sellingRegion === "string" ? m.sellingRegion.trim() : "";
    const next = typeof m.nextWeekSellingRegion === "string" ? m.nextWeekSellingRegion.trim() : "";
    const zip = typeof m.zipCode === "string" ? m.zipCode.trim() : "";
    if (!MARKET_ID.test(id) || !REGION.test(region) || ids.has(id)) continue;
    ids.add(id);
    const name = cleanText(m.marketName, 60);
    const street = cleanText(m.streetWithHouseNumber, 60);
    const town = cleanText(m.city, 60);
    const place = [ZIP.test(zip) ? zip : "", town].filter(Boolean).join(" ");
    const coords = marketCoords(m.latitude, m.longitude);
    out.push({
      chain: "penny",
      id,
      label: [name || "Penny", street, place].filter(Boolean).join(", "),
      ...(name ? { name } : {}),
      ...(street ? { street } : {}),
      ...(ZIP.test(zip) ? { zip } : {}),
      ...(town ? { town } : {}),
      ...(coords ?? {}),
      region,
      ...(next && next !== region && REGION.test(next) ? { nextRegion: next } : {}),
    });
  }
  return out.length ? out : null;
}
