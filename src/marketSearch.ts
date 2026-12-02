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

const ARTICLES = new Set(["d", "der", "dem", "den", "des", "die", "das"]);

/**
 * A town split into the words of its own place and of its river or region suffix: "Frankfurt am Main Griesheim" gives own
 * "frankfurt griesheim" and region "main", "Halle (Saale) Neustadt" gives own "halle neustadt" and region "saale", "Berlin-Neukölln"
 * keeps the district "neukölln" as own.
 */
function splitTown(town: string | undefined): { own: string[]; region: string[] } {
  const own: string[] = [];
  const region = [...(town ?? "").matchAll(/\(([^)]*)\)?/g)].flatMap((m) => foldName(m[1]).split(" ").filter(Boolean));
  for (const part of (town ?? "").replace(/\([^)]*\)?/g, " ").split(/\s*[-/,]\s*/)) {
    const words = foldName(part).split(" ").filter(Boolean);
    const cut = words.findIndex((w, i) => i > 0 && SUFFIX_WORDS.has(w));
    if (cut < 0) {
      own.push(...words);
      continue;
    }
    let end = cut + 1;
    while (end < words.length - 1 && ARTICLES.has(words[end])) end++;
    own.push(...words.slice(0, cut), ...words.slice(end + 1));
    region.push(...words.slice(cut, end + 1));
  }
  return { own, region };
}

/** Whether the words of `a` start the words of `b`. */
const isWordPrefix = (a: string[], b: string[]): boolean =>
  a.length > 0 && a.length <= b.length && a.every((w, i) => b[i] === w);

type TownFit = "exact" | "loose" | "suffixed";

/**
 * How a market's town fits the typed one: "exact" (same key, or the typed words all are words of the market's town as written:
 * "Berlin Spandau" for "Berlin-Spandau", "Frankfurt Oder" for "Frankfurt (Oder)"), "loose" (the words of one key are a leading word prefix
 * of the other: "Berlin Spandau", "Hamm Mitte" or "Halle Saale" find a market that says only "Berlin", "Hamm" or "Halle"), "suffixed" (loose,
 * but the market's town carries a river or region suffix of its own, "Frankfurt am Main", "Halle (Saale)": its store file does not name
 * the district, so it may still be the one), or undefined. A market with a district of its own that the query lacks ("Berlin-Neukölln"
 * for "Berlin Spandau") is another place.
 */
function townFit(market: string | undefined, query: string | undefined): TownFit | undefined {
  const km = townKey(market);
  const kq = townKey(query);
  if (!km || !kq) return undefined;
  if (km === kq) return "exact";
  const [wm, wq] = [km.split(" "), kq.split(" ")];
  // A single typed word is never a prefix of a longer market town ("Bad" is not "Bad Homburg").
  if (!isWordPrefix(wm, wq) && !(wq.length > 1 && isWordPrefix(wq, wm))) return undefined;
  const all = new Set(fullWords(market));
  if (fullWords(query).every((w) => all.has(w))) return "exact";
  const { own, region } = splitTown(market);
  if (own.length > wm.length) return undefined;
  return region.length ? "suffixed" : "loose";
}

const sameTown = (a: string | undefined, b: string | undefined): boolean => townFit(a, b) !== undefined;

/** How many leading digits the two postcodes share (0 when either is not a postcode). */
function sharedDigits(a: string, b: string): number {
  if (a.length !== 5 || b.length !== 5) return 0;
  let n = 0;
  while (n < 5 && a[n] === b[n]) n++;
  return n;
}

/** The postcodes of the markets that name the typed town words exactly: where the district is, without a postcode typed. */
function anchorZips(ranked: { market: Market; rank: number }[], town: string | undefined): string[] {
  return ranked
    .filter((r) => r.rank === 1 && townFit(r.market.town, town) === "exact")
    .map((r) => digits(r.market.zip))
    .filter((z) => z.length === 5);
}

/** Is a typed word the river or region suffix of a market that fits exactly ("Oder" for "Frankfurt (Oder)")? */
function namesRegion(ranked: { market: Market; rank: number }[], town: string | undefined): boolean {
  const typed = new Set(fullWords(town));
  return ranked
    .filter((r) => r.rank === 1 && townFit(r.market.town, town) === "exact")
    .some((r) => splitTown(r.market.town).region.some((w) => typed.has(w)));
}

const byLabel = (a: Market, b: Market): number => a.label.localeCompare(b.label, "de");

/** The markets that fit the query, nearest rank first, by postcode nearness and label within a rank, at most `max`. */
export function searchMarkets(markets: Market[], query: MarketQuery, max = MAX_MARKETS_PER_CHAIN): MarketSearch {
  let ranked: { market: Market; rank: number }[] = [];
  for (const market of markets) {
    const rank = marketRank(market, query);
    if (rank !== undefined) ranked.push({ market, rank });
  }
  const z = digits(query.zip);
  const anchors = z.length === 5 ? [] : anchorZips(ranked, query.town);
  // A market with a suffix of its own is dropped only when a typed word is the suffix of the exact hits ("Frankfurt Oder" is not "Frankfurt am Main").
  if (anchors.length && namesRegion(ranked, query.town))
    ranked = ranked.filter((r) => townFit(r.market.town, query.town) !== "suffixed");
  // In a big town the whole town has the same rank: the nearer postcode (shared leading digits, then the numeric gap) comes first. Without
  // a postcode the exact district hits are the reference, so the loose ones near them come before those far away.
  const looseness = (m: Market): number =>
    ({ exact: 0, loose: 1, suffixed: 2 })[townFit(m.town, query.town) ?? "exact"];
  const near = (m: Market): [number, number] => {
    const mz = digits(m.zip);
    if (z.length === 5) return [-sharedDigits(z, mz), mz.length === 5 ? Math.abs(Number(mz) - Number(z)) : 0];
    if (mz.length !== 5 || !anchors.length) return [0, 0];
    return [
      -Math.max(...anchors.map((a) => sharedDigits(a, mz))),
      Math.min(...anchors.map((a) => Math.abs(Number(a) - Number(mz)))),
    ];
  };
  ranked.sort((a, b) => {
    const [pa, ga] = near(a.market);
    const [pb, gb] = near(b.market);
    // Within the town rank the markets that name the typed words come first, the loose fits ("Berlin" for "Berlin Spandau") behind them.
    return (
      a.rank - b.rank || looseness(a.market) - looseness(b.market) || pa - pb || ga - gb || byLabel(a.market, b.market)
    );
  });
  return {
    markets: ranked.slice(0, Math.max(0, max)).map((r) => r.market),
    ...(isAmbiguous(ranked, z, query.town) ? { ambiguous: true } : {}),
  };
}

/**
 * A town name without a postcode that fits markets in more than one postcode region (first two digits): "Neustadt", "Frankfurt". Also
 * when exact and loose fits are mixed ("Berlin Spandau": one market says "Berlin-Spandau", others only "Berlin"): the district is not
 * in every market's town, so the markets shown may miss some. The user should give the postcode; the markets shown come first by fit.
 */
function isAmbiguous(ranked: { market: Market; rank: number }[], z: string, town: string | undefined): boolean {
  if (z.length >= 2) return false;
  const same = ranked.filter((r) => r.rank === 1);
  const regions = new Set(same.map((r) => digits(r.market.zip).slice(0, 2)));
  regions.delete("");
  if (regions.size > 1) return true;
  const fits = new Set(same.map((r) => townFit(r.market.town, town)));
  return fits.has("exact") && (fits.has("loose") || fits.has("suffixed"));
}
