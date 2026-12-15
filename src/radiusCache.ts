// The session cache of the radius search (issue #325, ADR 0012 D5): what was read (lists, Kaufland sitemap and files, Lidl towns, Globus pins), in memory only, gone after 30 minutes
// or with the plugin; a miss is remembered as well as a hit. Also the source of the offline fallback of the geocoding (src/geocode.ts `postcodeCentroid`). Split from src/radiusRead.ts (#645).
// Tests: tests/radiusRead.test.ts.

import type { StoreSlug } from "./chains/kauflandMarkets";
import type { LidlTown } from "./chains/lidlMarkets";
import type { Market } from "./chains/types";
import type { LatLng } from "./stopGeo";

/** What the session remembers of the lists, and for how long. */
export const CACHE_MS = 30 * 60_000;

/**
 * The lists read in this session. In memory only; also the source of the offline fallback of the geocoding (src/geocode.ts `postcodeCentroid`).
 * Only a radius search fills it, and a search needs a place already: the fallback helps when the place is changed within 30 minutes of a search,
 * not when it is saved for the first time (the lists of "Find stores" are not shared with it; ADR 0012 D3 says so).
 */
export class RadiusCache {
  private lists = new Map<string, { at: number; markets: Market[] }>();
  private slugs: { at: number; stores: StoreSlug[] } | undefined;
  private stores = new Map<string, { at: number; market: Market | null }>();
  private towns: { at: number; towns: LidlTown[] } | undefined;
  private townStores = new Map<string, { at: number; markets: Market[] }>();
  private pins = new Map<string, { at: number; pin: LatLng | null }>();

  constructor(private now: () => number = () => Date.now()) {}

  private fresh = (at: number): boolean => this.now() - at < CACHE_MS;

  list(id: string): Market[] | undefined {
    const e = this.lists.get(id);
    return e && this.fresh(e.at) ? e.markets : undefined;
  }
  setList(id: string, markets: Market[]): void {
    this.lists.set(id, { at: this.now(), markets });
  }
  sitemap(): StoreSlug[] | undefined {
    return this.slugs && this.fresh(this.slugs.at) ? this.slugs.stores : undefined;
  }
  setSitemap(stores: StoreSlug[]): void {
    this.slugs = { at: this.now(), stores };
  }
  /** A Kaufland store file read: the market, or null when the file was missing or not usable (not asked for again). */
  store(id: string): Market | null | undefined {
    const e = this.stores.get(id);
    return e && this.fresh(e.at) ? e.market : undefined;
  }
  setStore(id: string, market: Market | null): void {
    this.stores.set(id, { at: this.now(), market });
  }
  lidlTowns(): LidlTown[] | undefined {
    return this.towns && this.fresh(this.towns.at) ? this.towns.towns : undefined;
  }
  setLidlTowns(towns: LidlTown[]): void {
    this.towns = { at: this.now(), towns };
  }
  /** The stores of a Lidl town's payload (those with a place and those without). */
  lidlTown(slug: string): Market[] | undefined {
    const e = this.townStores.get(slug);
    return e && this.fresh(e.at) ? e.markets : undefined;
  }
  setLidlTown(slug: string, markets: Market[]): void {
    this.townStores.set(slug, { at: this.now(), markets });
  }
  pin(id: string): LatLng | null | undefined {
    const e = this.pins.get(id);
    return e && this.fresh(e.at) ? e.pin : undefined;
  }
  setPin(id: string, p: LatLng | null): void {
    this.pins.set(id, { at: this.now(), pin: p });
  }
  /** Every store of every list read in this session (not Kaufland files, not pins). */
  allLists(): Market[][] {
    return [...this.lists.values()].filter((e) => this.fresh(e.at)).map((e) => e.markets);
  }
}
