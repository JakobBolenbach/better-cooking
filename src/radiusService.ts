// The radius search and the geocoding of the place as a service (issue #325, ADR 0012 D3, D5): no UI (the next PR wires it). Two actions, both only
// on the user's tap, both through the shared request gate (src/requestGate.ts): while a price fetch or a store search holds it, nothing is sent and the
// answer is `busy`. `geocode` takes the typed place and gives the candidates the user picks from (Photon, at most two requests: the postcode alone, then the typed text; without a connection the centroid of
// the postcode from the lists read in this session). `search` reads the ticked chains (src/radiusRead.ts), builds the report per chain
// (src/radiusSearch.ts) and writes the stops table in one write through `StoresNotes.mergeSearch`; a cancelled or failed read writes nothing (the one exception: the user's own cancel, `cancelByUser`, while only Aldi Süd is still
// being read keeps and merges what the other chains found), a failed chain leaves its rows as they were. Requests use the guarded fetch of each chain (host list, pause per host, budget) and the guarded geo fetch
// (src/geoGet.ts), with the host pace of the gate. Tests: tests/radiusService.test.ts.

import { Notice } from "obsidian";
import { CHAINS } from "./chains";
import type { ChainId } from "./chains/types";
import { chainGet } from "./fetchChainRun";
import { foundRegionsOf } from "./foundRegion";
import { tr } from "./i18n";
import type { PriceCatalogs } from "./priceCatalogService";
import { postcodeOf } from "./chainCandidates";
import { geocodePlace, postcodeCentroid, type GeoCandidate } from "./geocode";
import { createGeoGet } from "./geoGet";
import { obsidianGeoTransport } from "./geoTransport";
import { OverpassShare } from "./overpassShare";
import type { Clock, PriceGet, Transport } from "./priceFetch";
import type { LocalStore } from "./localStore";
import type { PlaceQuery } from "./radiusMarkets";
import { RadiusCache } from "./radiusCache";
import { RadiusReader } from "./radiusRead";
import { recordRegions, recordSearch } from "./searchState";
import {
  buildOutcome,
  failReason,
  roundedPlace,
  type ChainRead,
  type ChainReport,
  type FailReason,
} from "./radiusSearch";
import { RequestGate } from "./requestGate";
import { todayIso } from "./parse";
import { inGermany, type LatLng } from "./stopGeo";
import type { EditReason } from "./noteEdit";
import type { FoundStop, MergeResult } from "./stopsMerge";
import type { PlanStops } from "./stopsPlan";
import type { StoresNotes } from "./storesService";

export interface GeocodeResult {
  /** `found`: candidates to pick from; `none`: the place is unknown; `failed`: no connection, a refusal or an unreadable answer, and no fallback; `busy`: another service holds the gate. */
  status: "found" | "none" | "failed" | "busy";
  candidates: GeoCandidate[];
  /** The candidates are the postcode centroid from lists read in this session, because Photon could not be asked or answered nothing usable. */
  offline?: boolean;
  /** Why Photon gave nothing (also when the fallback found something). */
  reason?: FailReason;
}

export interface RadiusRequest {
  /** The place's coordinates (2 decimals; rounded again here) and the radius in km. */
  home: LatLng;
  radius: number;
  /** The chains the user ticked. */
  chains: readonly ChainId[];
  /** The postcode saved with the place and its text, for REWE and EDEKA, which are asked by postcode (#645). Nothing finer than the postcode. */
  place?: PlaceQuery;
}

export interface RadiusResult {
  /** `done`: the table was written (or nothing was to be written); `busy`; `cancelled`: nothing was written; `invalid`: the place is outside Germany; `writeFailed`: the note could not be changed. */
  status: "done" | "busy" | "cancelled" | "invalid" | "writeFailed";
  reports: ChainReport[];
  merge?: { result: MergeResult; reason: EditReason };
  /** Requests and bytes of the run, for the log line and the budget check. */
  requests: number;
  bytes: number;
}

/** What the service needs from the plugin. */
export interface RadiusHost {
  /** The plugin's version (`manifest.version`), for the User-Agent of the Overpass requests. */
  version: string;
  gate: RequestGate;
  /** The price comparison is on (ADR 0020, `priceComparisonOn`): while it is not, neither Photon, Overpass nor a chain is asked. */
  enabled: () => boolean;
  stores: Pick<StoresNotes, "mergeSearch"> & { stops(): Promise<PlanStops> };
  /** Where the regions of the found stores are kept (the chain's prices note, #402). Unset: not kept. */
  regions?: Pick<PriceCatalogs, "rememberRegions">;
  /** Test seams: the transport of the chains' pages and the one of Photon and Overpass. */
  transport?: Transport;
  geoTransport?: Transport;
  /** Test seam: the clock of the pause per host. */
  clock?: Clock;
  /** Where the answer per chain is kept for the planner (src/searchState.ts): this device, not synchronised. Unset: not kept. */
  searchState?: LocalStore;
}

/** Did every ticked chain but Aldi Süd finish without a cancel, with Aldi Süd ticked and others besides it? Then a cancel only cost Aldi Süd's answer. */
function onlyAldiSuedLeft(ticked: readonly ChainId[], reads: ReadonlyMap<string, ChainRead>): boolean {
  const others = ticked.filter((id) => id !== "aldi-sued");
  if (!ticked.includes("aldi-sued") || !others.length) return false;
  const sued = reads.get("aldi-sued");
  if (sued && sued.error !== "cancelled") return false;
  return others.every((id) => reads.has(id) && reads.get(id)?.error !== "cancelled");
}

export class RadiusSearcher {
  readonly cache = new RadiusCache();
  /** The Overpass request of Aldi Süd, kept for ten minutes: a search after an early cancel takes over the one still running (#674). */
  private overpassShare = new OverpassShare(() => this.host.clock?.now() ?? Date.now());
  private gets = new Set<PriceGet>();
  private stopped = false;
  /** The run was stopped by the user's own cancel (not by unloading or switching the price comparison off): what the other chains found may be kept. */
  private byUser = false;
  /** `cancel` was called (unload, switched off): from then on nothing is written, whatever else is called. */
  private hard = false;

  constructor(private host: RadiusHost) {}

  /** Ends the run that is on: no further request is sent, nothing is written (unload, the price comparison switched off). */
  cancel(): void {
    this.stopped = true;
    this.hard = true;
    this.byUser = false;
    this.overpassShare.clear();
    for (const g of this.gets) g.cancel();
  }

  /**
   * The user's cancel button: like `cancel`, except that when only Aldi Süd (it may wait a minute for Overpass, beside the other chains) is still being read, or the whole run was
   * read already, what the other chains found is kept and merged (#660). Anything else that ends the run (`cancel`) writes nothing.
   */
  cancelByUser(): void {
    this.stopped = true;
    this.byUser = !this.hard;
    for (const g of this.gets) g.cancel();
  }

  private geoGet(share?: OverpassShare): PriceGet {
    const transport = this.host.geoTransport ?? obsidianGeoTransport(this.host.version);
    const get = createGeoGet(share ? share.wrap(transport) : transport, this.host.gate.pace, this.host.clock);
    this.gets.add(get);
    return get;
  }

  /** The place the user typed: Photon's candidates, or the postcode centroid of the lists of this session when Photon cannot help. */
  async geocode(typed: string): Promise<GeocodeResult> {
    if (!this.host.enabled()) return { status: "failed", candidates: [], reason: "cancelled" };
    const release = this.host.gate.acquire("search");
    if (!release) return { status: "busy", candidates: [] };
    this.stopped = false;
    const get = this.geoGet();
    let reason: FailReason | undefined;
    try {
      const hits = await geocodePlace(typed, get.get);
      if (hits?.length) return { status: "found", candidates: hits };
      if (hits) return { status: "none", candidates: [] };
      reason = "changed";
    } catch (e) {
      reason = failReason(e);
    } finally {
      this.gets.delete(get);
      release();
    }
    if (reason !== "cancelled") {
      const zip = postcodeOf(typed) ?? "";
      const centroid = postcodeCentroid(zip, this.cache.allLists().flat());
      if (centroid) return { status: "found", candidates: [centroid], offline: true, reason };
    }
    return { status: "failed", candidates: [], reason };
  }

  /**
   * Keeps what each chain's search answered, for rule (3) of the planner, and the regions of the stores it found (a search creates no prices note, so the plan
   * and the first fetch read them here, #402); a store that cannot be written changes nothing.
   */
  private remember(
    home: LatLng,
    radius: number,
    reports: ChainReport[],
    found: readonly FoundStop[],
    absent: Readonly<Record<string, readonly string[]>>,
  ): void {
    const store = this.host.searchState;
    if (!store) return;
    try {
      store.save(recordSearch(store.load(), home, radius, reports, todayIso(), absent));
      const regions = Object.fromEntries(foundRegionsOf(found, undefined).map((f) => [f.chain.id, f.entries]));
      if (Object.keys(regions).length) store.save(recordRegions(store.load(), home, radius, regions, todayIso()));
    } catch {
      /* nothing is kept: the plan then has no answer for these chains (a chain with no stop is none, Aldi Süd stays a candidate) */
    }
  }

  /** The regions of the found stores that are in the table now go into their chain's note: the table has no column for them (#402). */
  private async rememberRegions(found: FoundStop[], merged: MergeResult): Promise<void> {
    const regions = this.host.regions;
    if (!regions) return;
    const ids = new Set(merged.rows.map((r) => r.stop.id ?? ""));
    for (const { chain, entries } of foundRegionsOf(found, ids))
      if ((await regions.rememberRegions(chain, entries)) !== "written")
        new Notice(tr("regionNotSaved", { chain: chain.name }));
  }

  /** The radius search. The result lists every chain: found, none in the radius, failed with a reason, or not searchable. */
  async search(req: RadiusRequest, onStep: (asking: ChainId) => void = () => undefined): Promise<RadiusResult> {
    const empty = (status: RadiusResult["status"]): RadiusResult => ({ status, reports: [], requests: 0, bytes: 0 });
    const home = roundedPlace(req.home);
    if (!inGermany(home.lat, home.lng) || !Number.isFinite(req.radius) || req.radius <= 0 || req.radius > 50)
      return empty("invalid");
    if (!this.host.enabled()) return empty("cancelled");
    const release = this.host.gate.acquire("search");
    if (!release) return empty("busy");
    this.stopped = false;
    this.hard = false;
    this.byUser = false;
    const gets = new Map<ChainId, PriceGet>();
    const photon = this.geoGet();
    const overpass = this.geoGet(this.overpassShare);
    try {
      const plan = (await this.host.stores.stops()).stops;
      const known = plan.map((p) => p.stop);
      const rows = plan.filter((p) => p.source === "table").map((p) => p.stop);
      const stats = (): { requests: number; bytes: number } => {
        const all = [...gets.values(), photon, overpass].map((g) => g.stats());
        return { requests: all.reduce((n, s) => n + s.requests, 0), bytes: all.reduce((n, s) => n + s.bytes, 0) };
      };
      const reader = new RadiusReader({
        home,
        radius: req.radius,
        ticked: req.chains,
        ...(req.place ? { place: req.place } : {}),
        known,
        rows,
        getFor: (id) => {
          let g = gets.get(id);
          if (!g) {
            const chain = CHAINS.find((c) => c.id === id)!;
            g = chainGet(chain, this.host.transport, this.host.gate.pace, undefined, this.host.clock);
            gets.set(id, g);
            this.gets.add(g);
            // A fetch made after a cancel is born cancelled: it sends nothing.
            if (this.stopped) g.cancel();
          }
          return g;
        },
        photon,
        overpass,
        cache: this.cache,
        bytes: () => stats().bytes,
        step: onStep,
        stopped: () => this.stopped,
      });
      const reads = await reader.run();
      // The user's cancel after the last chain was read, or while only Aldi Süd (it may wait a minute for Overpass, beside the other chains) is still being read, keeps what the others
      // found: they are merged, and Aldi Süd is reported as cancelled and changes nothing, like a failed chain (#660). Unloading and switching off write nothing.
      const live = () => this.host.enabled() && !this.hard;
      const keep = this.byUser && live();
      const finished = req.chains.every((id) => reads.has(id) && reads.get(id)?.error !== "cancelled");
      const partial = keep && !finished && onlyAldiSuedLeft(req.chains, reads);
      if (partial) reads.set("aldi-sued", { markets: [], error: "cancelled" });
      const outcome = buildOutcome(home, req.radius, req.chains, reads, rows);
      const { requests, bytes } = stats();
      const cut = (this.stopped && !(keep && finished)) || [...reads.values()].some((r) => r.error === "cancelled");
      if (!partial && cut) return { status: "cancelled", reports: outcome.reports, requests, bytes };
      // Switched off or unloaded while the search ran: nothing is remembered and nothing is written.
      if (!live()) return { status: "cancelled", reports: outcome.reports, requests, bytes };
      this.remember(home, req.radius, outcome.reports, [...outcome.found, ...outcome.fill], outcome.absent);
      if (!outcome.found.length && !outcome.fill.length && !outcome.searched.length)
        return { status: "done", reports: outcome.reports, requests, bytes };
      const merged = await this.host.stores.mergeSearch({
        found: outcome.found,
        fill: outcome.fill,
        home,
        radius: req.radius,
        failed: outcome.failed,
        searched: outcome.searched,
      });
      if (merged && live()) await this.rememberRegions([...outcome.found, ...outcome.fill], merged.result);
      return {
        status: merged ? "done" : "writeFailed",
        reports: outcome.reports,
        ...(merged ? { merge: merged } : {}),
        requests,
        bytes,
      };
    } finally {
      for (const g of [...gets.values(), photon, overpass]) this.gets.delete(g);
      release();
    }
  }
}
