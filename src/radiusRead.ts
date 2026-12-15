// Reading the chains for the radius search (issue #325, ADR 0012 D5): one reader per chain on the injected guarded fetches, and a session cache
// of what was read (in memory only, gone after 30 minutes or with the plugin; pins too, a miss as well as a hit), so that a changed radius does not download the lists again. Penny
// (list, 3.9 MB), Aldi Nord (store page, 1.8 MB) and Fristo (market list) are plain lists with coordinates. Kaufland needs its sitemap and then
// the store files of the candidate towns, which come from the town index: the towns with coordinates of Penny, Aldi Nord and Fristo, read as an
// index even when those chains are not ticked (nothing personal is sent; the place stays on the device). Globus has no coordinates in any page:
// the centroid of the store's postcode from the lists is the pre-filter, then one Photon request per store inside (at most five, a pin kept in the
// stops table or in the session is not asked again). Aldi Süd comes from one Overpass query, best effort. A reader never throws for one chain's
// failure: it gives a `ChainRead` with the reason. Lidl is read through the town payloads of the nearest index towns.
// Tests: tests/radiusRead.test.ts.

import { findAldiSuedStores } from "./chains/aldiSuedStores";
import { listAldiNordStores } from "./chains/aldiNordStores";
import { listFristoMarkets } from "./chains/fristoMarkets";
import { listGlobusMarkets } from "./chains/globusMarkets";
import { listKauflandStores, readKauflandStores, type StoreSlug } from "./chains/kauflandMarkets";
import { mergeStore } from "./chains/lidlPayload";
import { listLidlTowns, MAX_TOWN_PAGES, readLidlTown, type LidlTown } from "./chains/lidlMarkets";
import { loadMarketList as listPennyMarkets } from "./chains/penny";
import { RADIUS_CHAINS } from "./chains";
import { FetchFailure, PageChanged, type ChainId, type Get, type Market } from "./chains/types";
import { pinOf } from "./geocode";
import type { PriceGet } from "./priceFetch";
import {
  GLOBUS_MARGIN_KM,
  MAX_GLOBUS_PINS,
  TOTAL_BYTES,
  addressOf,
  centroids,
  failReason,
  type FailReason,
  globusPrefilter,
  type ChainRead,
  type Hint,
} from "./radiusSearch";
import {
  kauflandCandidates,
  KAUFLAND_REACH_KM,
  LIDL_REACH_KM,
  lidlTownSlugs,
  MAX_KAUFLAND_FILES,
  townIndex,
} from "./radiusTowns";
import { kauflandFiles, MAX_OWN_LIDL_PAGES, ownTowns, unplacedRows } from "./radiusOwn";
import { readMarkets, type PlaceQuery } from "./radiusMarkets";
import type { LatLng } from "./stopGeo";
import type { Stop } from "./stops";

/** What the session remembers of the lists, and for how long. */
export const CACHE_MS = 30 * 60_000;

/** The reading of the Kaufland store files is `changed` when at least this many, and this share of the asked ones, are unreadable. */
const MIN_UNREADABLE = 3;
const UNREADABLE_SHARE = 0.8;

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

export interface ReadContext {
  home: LatLng;
  radius: number;
  ticked: readonly ChainId[];
  /** The postcode and the text of the place, for the chains that have only a search by postcode (REWE, EDEKA, #645). */
  place?: PlaceQuery;
  /** The stops of the note, for the pins of Globus stores that are in the table already. */
  known: readonly Stop[];
  /** The rows of the stops table (not those of an earlier beta's sections): the rows without coordinates are read through the chain's own source (#625). */
  rows: readonly Stop[];
  /** The guarded fetch of a chain's hosts, made once per run. */
  getFor(id: ChainId): PriceGet;
  /**
   * The guarded fetch for Photon (the pins of Globus stores) and the one for Overpass (Aldi Süd). Two, because a guarded fetch ends for good after a
   * timeout: a slow Overpass (it often is) must not take the Photon pins down with it. Both share the host pace.
   */
  photon: PriceGet;
  overpass: PriceGet;
  cache: RadiusCache;
  /** Bytes read in this run by all fetches together. */
  bytes(): number;
  /** Called before a chain is read. */
  step(id: ChainId): void;
  /** Has the user cancelled the run? Then no further chain is read and no further request is sent. */
  stopped(): boolean;
}

const BY_POSTCODE: ReadonlySet<ChainId> = new Set(RADIUS_CHAINS.filter((c) => c.byPostcode).map((c) => c.id));
const INDEX: readonly ChainId[] = ["penny", "aldi-nord", "fristo"];
const LISTERS: Partial<Record<ChainId, (get: Get) => Promise<Market[]>>> = {
  penny: listPennyMarkets,
  "aldi-nord": listAldiNordStores,
  fristo: listFristoMarkets,
  globus: listGlobusMarkets,
};

/** Reads a run's chains one after the other; the first failure of a kind that ends everything (a cancel) ends the run. */
export class RadiusReader {
  private errors = new Map<string, unknown>();
  readonly reads = new Map<string, ChainRead>();

  constructor(private ctx: ReadContext) {}

  /** A chain's whole list, from the session or one request; a failure is remembered for the run, so it is not asked twice. */
  private async list(id: ChainId): Promise<Market[]> {
    const cached = this.ctx.cache.list(id);
    if (cached) return cached;
    if (this.errors.has(id)) throw this.errors.get(id);
    try {
      if (this.ctx.bytes() >= TOTAL_BYTES) throw new FetchFailure("limit", "the search's byte budget is spent");
      const markets = await LISTERS[id]!(this.ctx.getFor(id).get);
      this.ctx.cache.setList(id, markets);
      return markets;
    } catch (e) {
      this.errors.set(id, e);
      throw e;
    }
  }

  /** The lists of the town index that could be read; a list that failed is missing from it. `first` is the first failure. */
  private async indexLists(): Promise<{ lists: Market[][]; first?: unknown }> {
    const lists: Market[][] = [];
    let first: unknown;
    for (const id of INDEX) {
      try {
        lists.push(await this.list(id));
      } catch (e) {
        if (e instanceof FetchFailure && e.kind === "cancelled") throw e;
        first ??= e;
      }
    }
    return { lists, first };
  }

  /** The reads of the ticked chains in the order of the chain list; stops early only for a cancel. */
  async run(): Promise<Map<string, ChainRead>> {
    for (const id of RADIUS_CHAINS.map((c) => c.id).filter((c) => this.ctx.ticked.includes(c))) {
      if (this.ctx.stopped()) break;
      this.ctx.step(id);
      let read: ChainRead;
      try {
        read = await this.one(id);
      } catch (e) {
        read = { markets: [], error: failReason(e) };
      }
      // A reader that stops with what it has read (Kaufland, Lidl) reports a cancel as a cut; the run is cancelled, not merely cut.
      if (this.ctx.stopped() && read.cut && !read.error) read = { markets: read.markets, error: "cancelled" };
      this.reads.set(id, read);
      if (read.error === "cancelled") break;
    }
    return this.reads;
  }

  private async one(id: ChainId): Promise<ChainRead> {
    if (id === "aldi-sued") return this.aldiSued();
    if (id === "kaufland") return this.kaufland();
    if (id === "globus") return this.globus();
    if (id === "lidl") return this.lidl();
    if (BY_POSTCODE.has(id)) return this.byPostcode(id);
    const markets = await this.list(id);
    // The list is the chain's whole list: a row of the note with an id that it does not hold is a store that is gone (#633).
    const have = new Set(markets.map((m) => m.id));
    return { markets, absent: unplacedRows(this.ctx.rows, id).flatMap((r) => (have.has(r.id!) ? [] : [r.id!])) };
  }

  /** REWE, EDEKA (#645): one request to the chain's market search with the postcode of the place; nothing is sent without one. */
  private async byPostcode(id: ChainId): Promise<ChainRead> {
    if (this.ctx.bytes() >= TOTAL_BYTES) throw new FetchFailure("limit", "the search's byte budget is spent");
    const chain = RADIUS_CHAINS.find((c) => c.id === id)!;
    return readMarkets(chain, this.ctx.place ?? {}, this.ctx.getFor(id).get);
  }

  private async aldiSued(): Promise<ChainRead> {
    const markets = await findAldiSuedStores(this.ctx.home, this.ctx.radius, this.ctx.overpass.get);
    if (!markets) return { markets: [], error: "changed" };
    return { markets };
  }

  private async kaufland(): Promise<ChainRead> {
    const { lists, first } = await this.indexLists();
    // Without any list the index is empty because the lists failed, not because there is no store: that is the failure, not "none".
    if (!lists.length) throw first;
    const ctx = this.ctx;
    const cache = ctx.cache;
    let slugs = cache.sitemap();
    if (!slugs) {
      if (ctx.bytes() >= TOTAL_BYTES) throw new FetchFailure("limit", "the search's byte budget is spent");
      slugs = await listKauflandStores(ctx.getFor("kaufland").get);
      cache.setSitemap(slugs);
    }
    const towns = townIndex(lists, ctx.home, ctx.radius + KAUFLAND_REACH_KM);
    // Rows of the note with an id but no coordinates come first (#625), at most MAX_OWN_KAUFLAND of the files: read by id, whatever town they are in.
    const own = unplacedRows(ctx.rows, "kaufland").map((r) => r.id!);
    const all = kauflandCandidates(slugs, towns, Infinity);
    const { ids: wanted, capped } = kauflandFiles(own, all, MAX_KAUFLAND_FILES, new Set(slugs.map((x) => x.id)));
    const fresh = wanted.filter((id) => cache.store(id) === undefined);
    let cut = false;
    if (fresh.length) {
      const got = await readKauflandStores(fresh, ctx.getFor("kaufland").get);
      cut = got.cut;
      // Almost all files unreadable (a status or a page that is not a store) is a site that changed, not a list of closed stores.
      if (got.unreadable.length >= MIN_UNREADABLE && got.unreadable.length >= got.asked.length * UNREADABLE_SHARE)
        throw new PageChanged("the Kaufland store files cannot be read");
      const byId = new Map(got.markets.map((m) => [m.id, m]));
      // After a cut the files not asked for yet stay unknown (asked for next time); the others are known: found, or missing (404, 410). An unreadable one stays unknown.
      for (const id of got.asked) if (byId.has(id)) cache.setStore(id, byId.get(id)!);
      for (const id of got.missing) cache.setStore(id, null);
    }
    const markets = wanted.map((id) => cache.store(id)).filter((m): m is Market => !!m);
    // The sitemap lists every store file: an id of a row that is not in it is a store that is gone (#633).
    const inMap = new Set(slugs.map((x) => x.id));
    // A store file that was asked for and is missing or unusable (cache `null`) counts too; one not asked for yet (`undefined`) does not.
    const absent = own.filter((id) => !inMap.has(id) || cache.store(id) === null);
    const hints: Hint[] = ["townsOnly"];
    if (capped) hints.push("capped");
    // A list of the index that failed leaves towns out: the result is cut (rows of earlier searches stay) and says why.
    if (first) hints.push("indexGaps");
    return {
      markets,
      absent,
      ...(cut || first ? { cut: true } : {}),
      ...(first ? { cutReason: failReason(first) } : {}),
      hints,
    };
  }

  /**
   * Lidl (ADR D5): the pages of the three nearest towns of the index that are in the sitemap (two requests per page: the town page, or for a town without one each of its street pages), the stores of their
   * payloads that have a place. The stores of nearby towns that a payload lists carry no coordinates and are not placed; their towns are read when
   * they are in the index. So only towns with known coordinates are searched, and at most three.
   */
  private async lidl(): Promise<ChainRead> {
    const { lists, first } = await this.indexLists();
    if (!lists.length) throw first;
    const ctx = this.ctx;
    let towns = ctx.cache.lidlTowns();
    if (!towns) {
      if (ctx.bytes() >= TOTAL_BYTES) throw new FetchFailure("limit", "the search's byte budget is spent");
      towns = await listLidlTowns(ctx.getFor("lidl").get);
      ctx.cache.setLidlTowns(towns);
    }
    const bySlug = new Map(towns.map((t) => [t.slug, t]));
    const pagesOf = (slug: string): number => bySlug.get(slug)?.pages.length ?? 1;
    // The town of a row without coordinates (#625) takes at most one of the pages; the towns near the user get the rest (a town that is both is read once, at the cost of the own page).
    const own = lidlTownSlugs(
      [...bySlug.keys()],
      ownTowns(unplacedRows(ctx.rows, "lidl")),
      MAX_OWN_LIDL_PAGES,
      pagesOf,
    );
    const spent = own.picked.reduce((n, p) => n + p.pages, 0);
    const near = lidlTownSlugs(
      [...bySlug.keys()],
      townIndex(lists, ctx.home, ctx.radius),
      MAX_TOWN_PAGES - spent,
      pagesOf,
      own.picked.map((p) => p.slug),
    );
    const picked = [...own.picked, ...near.picked];
    // Only the part near the user decides whether pages were left out: the towns of rows of the note do not make the search incomplete.
    const more = near.more;
    const markets = new Map<string, Market>();
    let cut = false;
    // A town taken from the cache still counts against the page budget (picked before reading): on purpose, to stay conservative.
    for (const { slug, pages } of picked) {
      const t = bySlug.get(slug)!;
      let town = ctx.cache.lidlTown(slug);
      if (!town) {
        try {
          town = (await readLidlTown(t, ctx.getFor("lidl").get, pages)) ?? [];
          // A town read only in part (the page budget ended inside it) is not remembered as the town.
          if (pages >= t.pages.length) ctx.cache.setLidlTown(slug, town);
        } catch (e) {
          if (e instanceof FetchFailure && (e.kind === "limit" || e.kind === "cancelled")) {
            cut = true;
            break;
          }
          throw e;
        }
      }
      for (const m of town) mergeStore(markets, m);
    }
    const hints: Hint[] = ["townsOnly"];
    if (more) hints.push("capped");
    if (ctx.radius > LIDL_REACH_KM) hints.push("reach");
    if (first) hints.push("indexGaps");
    return {
      markets: [...markets.values()],
      ...(cut || first ? { cut: true } : {}),
      ...(first ? { cutReason: failReason(first) } : {}),
      hints,
    };
  }

  /**
   * Globus (ADR D5): no store has coordinates in any page. The pre-filter is the postcode centroid taken from the index lists; without any of them
   * nothing can be placed, which is the failure of those lists, never "no store". A store without a centroid, a list of the index that failed, a
   * Photon failure or no fitting hit leaves a position missing: the result is cut (rows stay) and counts them in `pinsMissing`.
   */
  private async globus(): Promise<ChainRead> {
    const { lists, first } = await this.indexLists();
    if (!lists.length) throw first;
    const all = await this.list("globus");
    const c = centroids(lists);
    const { near, unplaced } = globusPrefilter(all, this.ctx.home, this.ctx.radius, c);
    const known = new Map<string, LatLng>();
    for (const s of this.ctx.known)
      if (s.chainId === "globus" && s.id && s.lat !== undefined && s.lng !== undefined)
        known.set(s.id, { lat: s.lat, lng: s.lng });
    const markets: Market[] = [];
    let pins = 0;
    let missing = 0;
    let stop = false;
    let cutReason: FailReason | undefined = first ? failReason(first) : undefined;
    for (const m of near) {
      let p: LatLng | null | undefined = known.get(m.id) ?? this.ctx.cache.pin(m.id);
      if (p === undefined && !stop && pins < MAX_GLOBUS_PINS) {
        try {
          const check = { zip: m.zip ?? "", centroid: c.zip.get(m.zip ?? ""), marginKm: GLOBUS_MARGIN_KM };
          p = (await pinOf(addressOf(m), this.ctx.photon.get, check)) ?? null;
          pins++;
          this.ctx.cache.setPin(m.id, p);
        } catch (e) {
          if (e instanceof FetchFailure && e.kind === "cancelled") throw e;
          stop = true;
          cutReason ??= failReason(e);
        }
      }
      if (p) markets.push({ ...m, lat: p.lat, lon: p.lng });
      else missing++;
    }
    const hints: Hint[] = [];
    if (first) hints.push("indexGaps");
    if (missing) hints.push("pinsMissing");
    // Stores without any centroid are counted apart: they cannot be told inside or outside, so they are no missing pin and cut nothing.
    if (!hints.length) return { markets, unplaced };
    return {
      markets,
      unplaced,
      hints,
      cut: true,
      ...(missing ? { pinsMissing: missing } : {}),
      ...(cutReason ? { cutReason } : {}),
    };
  }
}
