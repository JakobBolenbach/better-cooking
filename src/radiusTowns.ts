// The town index of the radius search (issue #325, ADR 0012 D5), split from src/radiusSearch.ts: the towns with coordinates of the Penny, Aldi Nord and
// Fristo lists inside the radius (plus 5 km for Kaufland), nearest first; the Kaufland store files and the Lidl pages that follow from them, inside
// their caps (40 files, three pages); and the measure of how many Kaufland stores the index reaches by name. Pure. Tests: tests/radiusSearch.test.ts,
// tests/radiusCoverage.test.ts.

import { candidatesFor, MAX_CANDIDATES, type StoreSlug } from "./chains/kauflandMarkets";
import { MAX_TOWN_PAGES } from "./chains/lidlMarkets";
import type { Market } from "./chains/types";
import { haversineKm } from "./geo";
import { townKey } from "./marketSearch";
import { foldName } from "./shopPrices";
import type { LatLng } from "./stopGeo";

/** Kaufland: towns of the index count up to this far beyond the radius (a store just outside a town of the index). */
export const KAUFLAND_REACH_KM = 5;
/** Store files of one Kaufland search (ADR D5, the cap of `MAX_CANDIDATES`). */
export const MAX_KAUFLAND_FILES = MAX_CANDIDATES;
export const placed = (m: Market): m is Market & { lat: number; lon: number } =>
  m.lat !== undefined && m.lon !== undefined;

export interface IndexTown {
  town: string;
  km: number;
}

/**
 * The towns of the lists that lie within `reachKm` of `home`, nearest first, each town once (by `townKey`: "Köln" and "Köln-Ostheim" are one).
 * A store without coordinates or town adds nothing. This is the index that tells where Kaufland and Lidl store files are worth reading.
 */
export function townIndex(lists: readonly (readonly Market[])[], home: LatLng, reachKm: number): IndexTown[] {
  const best = new Map<string, IndexTown>();
  for (const list of lists)
    for (const m of list) {
      if (!placed(m) || !m.town) continue;
      const key = townKey(m.town);
      if (!key) continue;
      const km = haversineKm(home, { lat: m.lat, lng: m.lon });
      const old = best.get(key);
      if (km <= reachKm && (!old || km < old.km)) best.set(key, { town: m.town, km });
    }
  return [...best.values()].sort((a, b) => a.km - b.km);
}

/** The Kaufland store files to read: the candidates of each town of the index, the nearest town first, each store once, at most `cap`. */
export function kauflandCandidates(
  stores: StoreSlug[],
  towns: readonly IndexTown[],
  cap = MAX_KAUFLAND_FILES,
): StoreSlug[] {
  const out: StoreSlug[] = [];
  const seen = new Set<string>();
  for (const t of towns) {
    for (const c of candidatesFor(stores, t.town)) {
      if (out.length >= cap) return out;
      if (!seen.has(c.id)) {
        seen.add(c.id);
        out.push(c);
      }
    }
  }
  return out;
}

/** Lidl's payload names the stores of a town and the nearby ones; only the town's own stores have coordinates, and it covers about this many km around the town. */
export const LIDL_REACH_KM = 22;

/**
 * The Lidl towns to read: for each town of the index (nearest first) the sitemap slug that is exactly its name ("Köln" is `koeln`), each slug once.
 * The budget `cap` counts pages (three, ADR D5, two requests each): `pagesOf(slug)` is what a town costs (a town page one, a town with only street pages one per
 * street). A town is taken while pages are left, so the last one may be read only in part (`pages` says how many of it). A town without a page of its
 * own of that name is skipped, never guessed by a prefix. `more` says that pages of the index's towns were left out.
 */
export function lidlTownSlugs(
  slugs: readonly string[],
  towns: readonly IndexTown[],
  cap = MAX_TOWN_PAGES,
  pagesOf: (slug: string) => number = () => 1,
  /** Slugs that were chosen already (the towns of rows of the note): skipped here, at no cost to this budget. */
  taken: readonly string[] = [],
): { picked: { slug: string; pages: number }[]; more: boolean } {
  // Compared folded on both sides ("Köln" and `koeln`, "Mülheim" and `muelheim` are the same town: `foldName` writes umlauts one way).
  const folded = (text: string): string =>
    foldName(text.replace(/-/g, " "))
      .split(" ")
      .map((w) => w.replace(/[^a-z0-9]/g, ""))
      .filter(Boolean)
      .join("-");
  const bySlug = new Map<string, string>();
  for (const slug of slugs) if (!bySlug.has(folded(slug))) bySlug.set(folded(slug), slug);
  const picked: { slug: string; pages: number }[] = [];
  let left = cap;
  let more = false;
  for (const t of towns) {
    // The town as the list wrote it ("Köln-Ostheim" is `koeln-ostheim`, rarely a page), then its head without district ("Köln" is `koeln`): exact both, never a prefix.
    const slug = bySlug.get(folded(t.town)) ?? bySlug.get(folded(townKey(t.town)));
    if (!slug || picked.some((p) => p.slug === slug) || taken.includes(slug)) continue;
    if (left <= 0) {
      more = true;
      break;
    }
    const pages = Math.max(1, pagesOf(slug));
    picked.push({ slug, pages: Math.min(pages, left) });
    if (pages > left) more = true;
    left -= Math.min(pages, left);
  }
  return { picked, more };
}

export interface Coverage {
  /** Kaufland stores in the sitemap. */
  stores: number;
  /** Of those, how many are a candidate of at least one town of the index (so a search near them would read their file). */
  covered: number;
}

/** How many Kaufland stores a set of index towns reaches by name (the measure of the ADR's open point): a store is covered when some town's candidates include it. */
export function kauflandCoverage(stores: StoreSlug[], towns: readonly string[]): Coverage {
  const hit = new Set<string>();
  for (const t of new Set(towns.map((x) => townKey(x)).filter(Boolean)))
    for (const c of candidatesFor(stores, t)) hit.add(c.id);
  return { stores: stores.length, covered: hit.size };
}
