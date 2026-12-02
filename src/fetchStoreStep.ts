// One store's step of a price fetch run (issue #238, ADR 0012 "When"): what is due at the store (src/fetchPlan.ts), the region step for a
// Penny market, the chain's read (src/fetchStoreRun.ts) and the write of the store's note through the catalog service. Split out of
// src/fetchPricesService.ts without a change in behaviour; the service passes what it owns (`StepDeps`). A failure of any part is the
// store's line, never the run's end. Tested through tests/fetchPricesService.test.ts.

import type { ChainSource, KnownDocument } from "./chains/types";
import { currentCatalog, mergeRun, worthWriting, type Merged, type StoreRun } from "./fetchMerge";
import { planStore, targetOf, type Target } from "./fetchPlan";
import type { FetchHost } from "./fetchPricesService";
import type { StoreProgress } from "./fetchProgress";
import { regionDue, regionStep, type RegionDeps } from "./fetchRegionStep";
import { skipped, stampOf, type RunContext } from "./fetchRunContext";
import type { RunEntry } from "./fetchStatus";
import { chainGet, runStore } from "./fetchStoreRun";
import { ledgerOver } from "./largeBudget";
import { todayIso } from "./parse";
import { isCatalogText, parseCatalog } from "./priceCatalog";
import type { CatalogWrite } from "./priceCatalogService";
import { AUTO_REGULAR_BUDGET_BYTES, type PriceGet } from "./priceFetch";
import type { RequestGate } from "./requestGate";
import type { StoreInfo } from "./storesNote";

/** What a store's step needs from the service. */
export interface StepDeps {
  host: FetchHost;
  gate: RequestGate;
  regionDeps: RegionDeps;
  /** Marks the store's progress step. */
  step: (id: string, step: StoreProgress["step"]) => void;
  /** The plugin is unloading: nothing more is written. */
  closed: () => boolean;
  /** The user cancelled the run. */
  cancelled: () => boolean;
}

/** The guarded fetch of a chain for this run: made once, shared by the stores of the chain. */
export function getOf(d: StepDeps, chain: ChainSource, gets: Map<string, PriceGet>): PriceGet {
  let get = gets.get(chain.id);
  if (!get) {
    get = chainGet(chain, d.host.transport, d.gate.pace, d.host.binaryTransport);
    gets.set(chain.id, get);
    if (d.cancelled()) get.cancel();
  }
  return get;
}

/** Writes the note of a store for a run (through the catalog service) and gives the line for the summary. */
export async function commitStore(
  d: StepDeps,
  store: StoreInfo,
  note: string,
  ctx: RunContext,
  run: StoreRun,
): Promise<RunEntry> {
  let merged: Merged = mergeRun(note, run);
  if (!d.closed() && worthWriting(run)) {
    const written: CatalogWrite = await d.host.catalogs.update(ctx.storesText, store.id, (before) => {
      merged = mergeRun(before, run);
      return merged.catalog;
    });
    if (written === "foreign") return skipped(store.name, "foreign");
    if (written === "failed")
      return { ...merged.entry, name: store.name, outcome: { status: "error", products: [], urls: [] } };
  }
  return { ...merged.entry, name: store.name };
}

/** One store: the line for the summary. A failure of any part of it is that store's line, never the run's end. */
export async function fetchStore(d: StepDeps, store: StoreInfo, note: string, ctx: RunContext): Promise<RunEntry> {
  const target: Target | undefined = targetOf(store);
  if (!target) return skipped(store.name, "unavailable");
  if (target.kind === "unknown") return skipped(store.name, "unavailable");
  if (target.kind === "noMarket") return skipped(store.name, "noMarket");
  if (note.trim() && !parseCatalog(note).ok && !isCatalogText(note)) return skipped(store.name, "foreign");
  const { chain } = target;
  const now = (d.host.now ?? (() => new Date()))();
  const today = todayIso(now);
  const stamp = stampOf(now);
  try {
    const get = getOf(d, chain, ctx.gets);
    const options = { force: ctx.force, choices: ctx.choices, store: store.name };
    let market = target.market;
    let plan = planStore(chain, currentCatalog(note, chain, market), ctx.wanted, today, options);
    // What the note says about the chain's document; a forced fetch ("fetch again") passes nothing, so the document is read anew.
    const here = currentCatalog(note, chain, market);
    const known: KnownDocument = ctx.force
      ? {}
      : {
          ...(here?.header.flyer ? { flyer: here.header.flyer } : {}),
          ...(here?.header.tried ? { tried: here.header.tried } : {}),
          offers: here?.offers.length ?? 0,
        };
    // After a cancel or a timeout of this chain nothing more is sent: no attempt is recorded for a store that was never asked.
    if (get.ended() && (plan.offers || plan.wanted.length > 0)) return skipped(store.name, "cancelled");
    // The region is looked up only when offers are to be read, and not when this week's region is known (a fetch of this week, or a search).
    if (plan.offers && regionDue(chain, market, note, today, d.host.confirmedRegions)) {
      const step = await regionStep(d.regionDeps, store, note, ctx, { chain, market, today, stamp }, get);
      if ("entry" in step) return step.entry;
      market = step.market;
      plan = planStore(chain, currentCatalog(note, chain, market), ctx.wanted, today, options);
    }
    if (!plan.offers && plan.wanted.length === 0) {
      return { name: store.name, outcome: { status: "ok", products: [], urls: [] }, offers: 0, regular: 0 };
    }
    const run = await runStore(chain, market, plan, get, {
      today,
      stamp,
      ...(ctx.auto ? { regularBudget: AUTO_REGULAR_BUDGET_BYTES } : {}),
      offerCache: ctx.offerCache,
      known,
      pdf: ctx.pdf,
      ...(chain.large ? { ledger: ledgerOver(d.host.largeTries, today) } : {}),
      onStep: (step) => d.step(store.id, step),
    });
    return await commitStore(d, store, note, ctx, run);
  } catch {
    return { name: store.name, outcome: { status: "error", products: [], urls: [] }, offers: 0, regular: 0 };
  }
}
