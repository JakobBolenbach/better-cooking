// "Find stores" (issue #238, ADR 0012 "Markets"): from the list of markets a chain publishes to the few the user picks from, by postcode or
// town. No geocoding, no coordinates, no distance: the postcode prefix is a coarse but honest stand-in. Pure; the chain modules fetch the
// list (it is never stored in the vault). Tests: tests/marketSearch.test.ts.

import type { Market, MarketSearch } from "./chains/types";
import { foldName } from "./shopPrices";

/** At most this many markets per chain are offered. */
export const MAX_MARKETS_PER_CHAIN = 10;

export interface MarketQuery {
  zip?: string;
  town?: string;
}

const digits = (s: string | undefined): string => (s ?? "").replace(/\D+/g, "").slice(0, 5);

/**
 * How near a market is to the query: 0 same postcode, 1 same town (folded), 2 same first 3 digits, 3 same first 2 digits; undefined when
 * it is none of them. A postcode typed only in part (2 to 4 digits) counts as the same postcode for the markets that start with it.
 * With a postcode of at least 2 digits the town counts only together with the same first two digits: Penny writes "Frankfurt" for
 * Frankfurt (Oder) and Frankfurt am Main, and "Neustadt" for three towns far apart.
 */
export function marketRank(market: Pick<Market, "zip" | "town">, query: MarketQuery): 0 | 1 | 2 | 3 | undefined {
  const z = digits(query.zip);
  const mz = digits(market.zip);
  if (z.length >= 2 && mz.length === 5) {
    if (z.length === 5 ? mz === z : mz.startsWith(z)) return 0;
  }
  const sameRegion = z.length < 2 || (mz.length === 5 && mz.slice(0, 2) === z.slice(0, 2));
  if (sameRegion && sameTown(market.town, query.town)) return 1;
  if (z.length === 5 && mz.length === 5) {
    if (mz.slice(0, 3) === z.slice(0, 3)) return 2;
    if (mz.slice(0, 2) === z.slice(0, 2)) return 3;
  }
  return undefined;
}

/** Words that start a suffix of a town name ("Frankfurt am Main", "Hamm a. d. Sieg", "Au i. d. Hallertau", "Biberach an der Riss"). */
const SUFFIX_WORDS = new Set(["am", "an", "a", "i", "im", "in", "ob", "bei", "vor", "unter", "b", "v"]);

/**
 * The town without district and river or region suffix, folded: "Köln-Ostheim", "Berlin (Neukölln)", "Frankfurt / Höchst",
 * "Frankfurt am Main", "Frankfurt (Oder)" and "Neustadt a. d. Weinstraße" give "köln", "berlin", "frankfurt", "frankfurt", "neustadt".
 */
export function townKey(town: string | undefined): string {
  const head = (town ?? "").replace(/\([^)]*\)?/g, " ").split(/\s*[-/,]\s*/)[0] ?? "";
  const words = foldName(head).split(" ").filter(Boolean);
  const cut = words.findIndex((w, i) => i > 0 && SUFFIX_WORDS.has(w));
  return (cut > 0 ? words.slice(0, cut) : words).join(" ");
}

/** The words of a town as written, district and bracket included, folded: "Berlin-Spandau" and "Frankfurt (Oder)" give two words each. */
const fullWords = (town: string | undefined): string[] =>
  foldName((town ?? "").replace(/[()\-/,]/g, " "))
    .split(" ")
    .filter(Boolean);

/** Whether the words of `a` start the words of `b`. */
const isWordPrefix = (a: string[], b: string[]): boolean =>
  a.length > 0 && a.length <= b.length && a.every((w, i) => b[i] === w);

/**
 * How a market's town fits the typed one: "exact" (same key, or the typed words all are words of the market's town as written:
 * "Berlin Spandau" for "Berlin-Spandau", "Frankfurt Oder" for "Frankfurt (Oder)"), "loose" (the words of one key are a leading word prefix
 * of the other: "Berlin Spandau", "Hamm Mitte" or "Halle Saale" find a market that says only "Berlin", "Hamm" or "Halle"), or undefined.
 */
function townFit(market: string | undefined, query: string | undefined): "exact" | "loose" | undefined {
  const km = townKey(market);
  const kq = townKey(query);
  if (!km || !kq) return undefined;
  if (km === kq) return "exact";
  const [wm, wq] = [km.split(" "), kq.split(" ")];
  // A single typed word is never a prefix of a longer market town ("Bad" is not "Bad Homburg").
  if (!isWordPrefix(wm, wq) && !(wq.length > 1 && isWordPrefix(wq, wm))) return undefined;
  const all = new Set(fullWords(market));
  return fullWords(query).every((w) => all.has(w)) ? "exact" : "loose";
}

const sameTown = (a: string | undefined, b: string | undefined): boolean => townFit(a, b) !== undefined;

/** How many leading digits the two postcodes share (0 when either is not a postcode). */
function sharedDigits(a: string, b: string): number {
  if (a.length !== 5 || b.length !== 5) return 0;
  let n = 0;
  while (n < 5 && a[n] === b[n]) n++;
  return n;
}

const byLabel = (a: Market, b: Market): number => a.label.localeCompare(b.label, "de");

/** The markets that fit the query, nearest rank first, by postcode nearness and label within a rank, at most `max`. */
export function searchMarkets(markets: Market[], query: MarketQuery, max = MAX_MARKETS_PER_CHAIN): MarketSearch {
  const ranked: { market: Market; rank: number }[] = [];
  for (const market of markets) {
    const rank = marketRank(market, query);
    if (rank !== undefined) ranked.push({ market, rank });
  }
  const z = digits(query.zip);
  // A loose fit ("Berlin Spandau" for a market in "Berlin") only counts while no market fits the typed words exactly.
  if (ranked.some((r) => r.rank === 1 && townFit(r.market.town, query.town) === "exact")) {
    for (let i = ranked.length - 1; i >= 0; i--)
      if (ranked[i].rank === 1 && townFit(ranked[i].market.town, query.town) === "loose") ranked.splice(i, 1);
  }
  // In a big town the whole town has the same rank: the nearer postcode (shared leading digits, then the numeric gap) comes first.
  const near = (m: Market): [number, number] => {
    const mz = digits(m.zip);
    return [-sharedDigits(z, mz), mz.length === 5 && z.length === 5 ? Math.abs(Number(mz) - Number(z)) : 0];
  };
  ranked.sort((a, b) => {
    const [pa, ga] = near(a.market);
    const [pb, gb] = near(b.market);
    return a.rank - b.rank || pa - pb || ga - gb || byLabel(a.market, b.market);
  });
  return {
    markets: ranked.slice(0, Math.max(0, max)).map((r) => r.market),
    ...(isAmbiguous(ranked, z) ? { ambiguous: true } : {}),
  };
}

/**
 * A town name without a postcode that fits markets in more than one postcode region (first two digits): "Neustadt", "Frankfurt". The
 * user should give the postcode; the markets shown are only the first ones by label.
 */
function isAmbiguous(ranked: { market: Market; rank: number }[], z: string): boolean {
  if (z.length >= 2) return false;
  const regions = new Set(ranked.filter((r) => r.rank === 1).map((r) => digits(r.market.zip).slice(0, 2)));
  regions.delete("");
  return regions.size > 1;
}
