// Fristo, the market list (issue #238, ADR 0012 "Markets"): the market finder page `/angebote-maerkte/marktfinder/` (about 140 KB) holds the
// whole list as an inline script, `marketslist=[['8.05','48.63','FRISTO Getränkemarkt Achern',452,'<route url>','Güterhallenstraße 13','77855','Achern',
// '<phone>','<hours>','/angebote-maerkte/marktfinder/marktdetail/achern-.../',pathToPinIcon,],...]`: longitude, latitude, name, number, route
// link, street, postcode, town, phone, hours, market page, icon. It is JavaScript, not JSON (single quotes, a trailing comma, a bare name), so
// it is cut apart by a small scanner that only knows arrays, quoted strings and bare words; nothing is evaluated. Kept: name, number, street,
// postcode, town, market page, and the coordinates when they lie in Germany (`marketCoords`). The coordinates of the page's own schema.org data are wrong
// (a market in Baden shows a place in Bavaria); the ones in this list are the map's own. Phone, hours and route link are dropped. Pure.
// Tests: tests/chains/fristo.test.ts.

import { searchMarkets } from "../marketSearch";
import { cleanText } from "./common";
import { marketCoords } from "./marketCoords";
import { MARKET_LIST_PATH, marketIdOf, ORIGIN } from "./fristoData";
import { PageChanged, type Get, type Market, type MarketSearch } from "./types";

const MAX_MARKETS = 1500;
const MAX_SCAN = 3_000_000;
const ZIP = /^\d{5}$/;
const START = "marketslist=[[";

const ESCAPES: Record<string, string> = { n: " ", t: " ", r: " ", b: " ", f: " " };

/** One quoted string starting at `i` (the quote); the text and the index after the closing quote, or null when it does not close. */
function quoted(src: string, i: number, limit: number): { value: string; next: number } | null {
  const quote = src[i];
  let value = "";
  for (let j = i + 1; j < limit; j++) {
    const ch = src[j];
    if (ch === quote) return { value, next: j + 1 };
    if (ch !== "\\") {
      value += ch;
      continue;
    }
    const e = src[++j];
    if (e === "u" && /^[0-9a-f]{4}$/i.test(src.slice(j + 1, j + 5))) {
      value += String.fromCharCode(parseInt(src.slice(j + 1, j + 5), 16));
      j += 4;
    } else value += e === undefined ? "" : (ESCAPES[e] ?? e);
  }
  return null;
}

/**
 * The rows of `marketslist=[[...],[...]]`: each an array of strings (numbers and bare words as their text). Null when the list is not there
 * or does not close (the page changed). At most `MAX_MARKETS` rows and `MAX_SCAN` characters are read.
 */
export function scanRows(html: string): string[][] | null {
  const at = html.indexOf(START);
  if (at < 0) return null;
  const src = html.slice(at + "marketslist=".length, at + "marketslist=".length + MAX_SCAN);
  const rows: string[][] = [];
  let row: string[] | null = null;
  for (let i = 1; i < src.length;) {
    const ch = src[i];
    if (ch === "[" && !row) {
      row = [];
      i++;
    } else if (ch === "]") {
      if (!row) return rows;
      rows.push(row);
      row = null;
      i++;
      if (rows.length > MAX_MARKETS) return null;
    } else if (ch === "'" || ch === '"') {
      const s = quoted(src, i, src.length);
      if (!s || !row) return null;
      row.push(s.value);
      i = s.next;
    } else if (ch === "," || /\s/.test(ch)) i++;
    else if (/[\w.-]/.test(ch)) {
      let j = i;
      while (j < src.length && /[\w.-]/.test(src[j])) j++;
      if (!row) return null;
      row.push(src.slice(i, j));
      i = j;
    } else return null;
  }
  return null;
}

/** The markets of a market finder page; null when the list is missing or has no valid market (the page changed). */
export function parseFristoMarkets(html: string): Market[] | null {
  const rows = scanRows(html);
  if (!rows) return null;
  const out: Market[] = [];
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.length < 11) continue;
    const id = marketIdOf(r[3], r[10]);
    if (!id || ids.has(id)) continue;
    ids.add(id);
    const zip = r[6].trim();
    const town = cleanText(r[7], 60);
    const name = cleanText(r[2], 60);
    const street = cleanText(r[5], 60);
    const coords = marketCoords(r[1], r[0]);
    out.push({
      chain: "fristo",
      id,
      label: [name || "Fristo", street, [ZIP.test(zip) ? zip : "", town].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(", "),
      ...(ZIP.test(zip) ? { zip } : {}),
      ...(town ? { town } : {}),
      ...(name ? { name } : {}),
      ...(street ? { street } : {}),
      ...(coords ?? {}),
    });
  }
  return out.length ? out : null;
}

/** The whole list of markets (one request, with coordinates); a list that cannot be read is a `PageChanged`. */
export async function listFristoMarkets(get: Get): Promise<Market[]> {
  const res = await get(`${ORIGIN}${MARKET_LIST_PATH}`);
  const list = res.status === 200 ? parseFristoMarkets(res.text) : null;
  if (!list) throw new PageChanged("Fristo: the list of markets could not be read.");
  return list;
}

/** Markets near a postcode or town. Only the downloaded list is searched; a list that cannot be read is a `PageChanged`. */
export async function findFristoMarkets(query: { zip?: string; town?: string }, get: Get): Promise<MarketSearch> {
  if (!query.zip?.trim() && !query.town?.trim()) return { markets: [] };
  return searchMarkets(await listFristoMarkets(get), query);
}
