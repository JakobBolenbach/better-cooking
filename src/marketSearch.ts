// Which markets of a chain fit what the user typed (issue #238, ADR 0012 "Markets"): the same postcode, the same town, the same first
// three digits, the same first two digits, in that order, at most 10. No geocoding, no coordinates, no distances. Pure, no network.
// Used by the chains that list their markets by postcode or town (Kaufland, later Penny and Globus). Tests: tests/marketSearch.test.ts.

export interface MarketQuery {
  zip?: string;
  town?: string;
}

interface Located {
  zip?: string;
  town?: string;
}

/** A chain that lists its markets by town cannot use a postcode alone: the caller shows "enter the town of the market" instead of "no market found". */
export class NeedsTown extends Error {
  constructor(readonly chain: string) {
    super(`${chain}: a search by postcode alone is not possible, the town is needed.`);
    this.name = "NeedsTown";
  }
}

/** The most markets one search shows. */
export const MAX_MARKETS = 10;

const FOLD: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/** A town as one comparable key: lower case, umlauts as "ae", "oe", "ue", "ss", words joined by "-" ("Frankfurt am Main" is "frankfurt-am-main"). */
export function townKey(town: string | undefined): string {
  if (!town) return "";
  return town
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[äöüß]/g, (c) => FOLD[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The postcode if it is five digits, else "". */
export const cleanZip = (zip: string | undefined): string => (zip && /^\d{5}$/.test(zip.trim()) ? zip.trim() : "");

/** 0 same postcode, 1 same town, 2 same first three digits, 3 same first two digits, undefined: no match. */
function rank(m: Located, zip: string, town: string): number | undefined {
  const mz = cleanZip(m.zip);
  if (zip && mz === zip) return 0;
  if (town && townKey(m.town) === town) return 1;
  if (zip && mz && mz.slice(0, 3) === zip.slice(0, 3)) return 2;
  if (zip && mz && mz.slice(0, 2) === zip.slice(0, 2)) return 3;
  return undefined;
}

/** The markets that fit the query, best first (input order within a rank), at most `max`. A query with neither a valid postcode nor a town finds none. */
export function filterMarkets<T extends Located>(markets: readonly T[], query: MarketQuery, max = MAX_MARKETS): T[] {
  const zip = cleanZip(query.zip);
  const town = townKey(query.town);
  if (!zip && !town) return [];
  const ranked: { m: T; r: number; i: number }[] = [];
  markets.forEach((m, i) => {
    const r = rank(m, zip, town);
    if (r !== undefined) ranked.push({ m, r, i });
  });
  ranked.sort((a, b) => a.r - b.r || a.i - b.i);
  return ranked.slice(0, max).map((x) => x.m);
}
