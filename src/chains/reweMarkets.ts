// REWE, the market search (ADR 0018): GET /shop/api/marketselection/zipcodes/<postcode>/services/pickup answers JSON, a list of the pickup markets around the postcode
// (about 20, about 7 KB). One entry is read for: `wwIdent` (the market id), `displayName`, `companyName`, `street`, `houseNumber` (null in the answers read), `zipCode`, `city`,
// `latitude` and `longitude` (strings). Only these are kept (no distance, no map address, no pickup variant). An entry without a usable id is not offered but counted (`skipped`).
// The query is the postcode the user typed (five digits), and only on the user's tap; a text without a postcode gives no request and asks for one (`ambiguous`, "Please give a postcode").
// Pure parser; the fetch is the injected `get`. A refusal (403, 429, a challenge page, an HTML page where JSON is expected) is `blocked`, never retried. Tests: tests/chains/reweMarkets.test.ts.

import { asRecord, cleanText } from "./common";
import { marketCoords } from "./marketCoords";
import { marketsPath, MARKET_ID, ORIGIN, refuseHtml, ZIP } from "./reweData";
import { PageChanged, type Get, type Market, type MarketSearch } from "./types";

/** More entries than this are not read (the service gave 20). */
const MAX_RESULTS = 40;

const idOf = (v: unknown): string | undefined => {
  const t = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  return MARKET_ID.test(t) ? t : undefined;
};

/** The markets of an answer, and how many entries had no usable id; null when the text is not a list (JSON of another shape, or not JSON). */
export function parseMarkets(body: string): { markets: Market[]; skipped: number } | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const out: Market[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const entry of data.slice(0, MAX_RESULTS)) {
    const r = asRecord(entry);
    const id = idOf(r?.wwIdent);
    if (!r || !id) {
      skipped++;
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    const name = cleanText(r.displayName, 60) || "REWE";
    const street = [cleanText(r.street, 60), cleanText(r.houseNumber, 10)].filter(Boolean).join(" ");
    const zipText = cleanText(r.zipCode, 5);
    const town = cleanText(r.city, 60);
    const zip = ZIP.test(zipText) ? zipText : undefined;
    const address = [street, [zip, town].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const coords = marketCoords(r.latitude, r.longitude);
    out.push({
      chain: "rewe",
      id,
      label: [name, address].filter(Boolean).join(", "),
      name,
      ...(street ? { street } : {}),
      ...(zip ? { zip } : {}),
      ...(town ? { town } : {}),
      ...(coords ?? {}),
    });
  }
  return { markets: out, skipped };
}

/**
 * One request: the pickup markets around the typed postcode. Without a postcode in the typed text nothing is sent. An answer that is not a list is `PageChanged`
 * (a web page where JSON is expected is a refusal: `blocked`); 404 is a postcode without markets.
 */
export async function findReweMarkets(query: { zip?: string; town?: string }, get: Get): Promise<MarketSearch> {
  const zip = query.zip && ZIP.test(query.zip) ? query.zip : undefined;
  if (!zip) return { markets: [], ambiguous: true };
  const url = `${ORIGIN}${marketsPath(zip)}`;
  const res = await get(url);
  if (res.status === 200) refuseHtml(res.text, url);
  if (res.status === 404 || res.status === 410) return { markets: [] };
  const read = res.status === 200 ? parseMarkets(res.text) : null;
  if (!read) throw new PageChanged("REWE: the market selection has not the expected shape.");
  return { markets: read.markets, ...(read.skipped ? { skipped: read.skipped } : {}) };
}
