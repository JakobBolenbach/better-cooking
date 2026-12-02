// "Fetch prices" in the vault (issue #238, ADR 0012 "When"): for every store of the Stores note with a `- Chain:` line, decide what is due
// (src/fetchPlan.ts), let the chain read it (src/fetchStoreRun.ts) and write the store's own note in `Preise/` through the catalog service,
// one store after the other, with progress and a cancel. A run starts only from the user's tap. Nothing here reads the clock on its own
// or starts by itself: no timer, no start-up, no background. The first-run notice is confirmed per device (`localStore`). Tested in
// tests/fetchPricesService.test.ts; the pure parts in tests/fetchPlan.test.ts and tests/fetchMerge.test.ts.

import { currentCatalog, mergeRun, worthWriting, type Merged } from "./fetchMerge";
import { planStore, targetOf, wantedOf, type Target } from "./fetchPlan";
import {
  IDLE,
  type ChainInUse,
  type FetchState,
  type PricesApi,
  type RunRequest,
  type StoreProgress,
} from "./fetchProgress";
import type { RunEntry } from "./fetchStatus";
import { runStore } from "./fetchStoreRun";
import type { LocalStore } from "./localStore";
import { todayIso } from "./parse";
import { isCatalogText, parseCatalog } from "./priceCatalog";
import type { CatalogWrite, PriceCatalogs } from "./priceCatalogService";
import type { PriceGet, Transport } from "./priceFetch";
import { shopItemsFromList } from "./shopPlanItems";
import { parseStoresNote, type StoreInfo } from "./storesNote";

/** What the service needs from the plugin. */
export interface FetchHost {
  shoppingText: () => Promise<string>;
  storesText: () => Promise<string>;
  catalogs: Pick<PriceCatalogs, "readTexts" | "update">;
  /** Where "the first-run notice was confirmed" is kept: this device and vault, not synchronised. */
  confirmation: LocalStore;
  now?: () => Date;
  /** The transport of the requests; the real one (`requestUrl`) when absent. */
  transport?: Transport;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** The fetch time as the note writes it: the day and the minute ("2026-12-02T14:05"). */
export const stampOf = (d: Date): string => `${todayIso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** A line for a store that is not fetched. */
const skipped = (name: string, why: NonNullable<RunEntry["skipped"]>): RunEntry => ({
  name,
  outcome: { status: why === "cancelled" ? "partial" : "error", products: [], urls: [] },
  offers: 0,
  regular: 0,
  skipped: why,
});

export class PriceFetcher implements PricesApi {
  private current: FetchState = IDLE;
  private listeners = new Set<() => void>();
  private cancelled = false;
  private active: PriceGet | undefined;

  constructor(private host: FetchHost) {}

  state(): FetchState {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private set(next: FetchState): void {
    this.current = next;
    for (const l of [...this.listeners]) l();
  }

  confirmed(): boolean {
    try {
      return this.host.confirmation.load() === true;
    } catch {
      return false;
    }
  }

  confirm(): void {
    try {
      this.host.confirmation.save(true);
    } catch {
      /* the notice is shown again next time */
    }
  }

  chainsInUse(storesText: string): ChainInUse[] {
    const seen = new Map<string, ChainInUse>();
    for (const s of parseStoresNote(storesText).stores) {
      const t = targetOf(s);
      if (t?.kind === "ready" && !seen.has(t.chain.id))
        seen.set(t.chain.id, { name: t.chain.name, hosts: [...t.chain.hosts] });
    }
    return [...seen.values()];
  }

  cancel(): void {
    this.cancelled = true;
    this.active?.cancel();
  }

  private step(id: string, step: StoreProgress["step"]): void {
    this.set({ ...this.current, stores: this.current.stores.map((s) => (s.id === id ? { ...s, step } : s)) });
  }

  /** Fetches for every store with a chain, one after the other. Does nothing while a run is on. */
  async run(request: RunRequest = {}): Promise<void> {
    if (this.current.running) return;
    this.cancelled = false;
    const [storesText, shopping] = await Promise.all([this.host.storesText(), this.host.shoppingText()]);
    const stores = parseStoresNote(storesText).stores.filter((s) => s.chain);
    this.set({
      running: true,
      stores: stores.map((s) => ({ id: s.id, name: s.name, step: "waiting" })),
      entries: this.current.entries,
    });
    const entries: RunEntry[] = [];
    try {
      const texts = await this.host.catalogs.readTexts(storesText);
      const wanted = wantedOf(shopItemsFromList(shopping));
      for (const s of stores) {
        if (this.cancelled) entries.push(skipped(s.name, "cancelled"));
        else entries.push(await this.store(s, storesText, texts[s.id] ?? "", wanted, request.force === true));
        this.step(s.id, "done");
      }
    } finally {
      this.active = undefined;
      this.set({ running: false, stores: this.current.stores, entries });
    }
  }

  /** One store: the line for the summary. A failure of any part of it is that store's line, never the run's end. */
  private async store(
    store: StoreInfo,
    storesText: string,
    note: string,
    wanted: ReturnType<typeof wantedOf>,
    force: boolean,
  ): Promise<RunEntry> {
    const target: Target | undefined = targetOf(store);
    if (!target) return skipped(store.name, "unavailable");
    if (target.kind === "unknown") return skipped(store.name, "unavailable");
    if (target.kind === "noMarket") return skipped(store.name, "noMarket");
    if (note.trim() && !parseCatalog(note).ok && !isCatalogText(note)) return skipped(store.name, "foreign");
    const { chain, market } = target;
    const now = (this.host.now ?? (() => new Date()))();
    const today = todayIso(now);
    const plan = planStore(chain, currentCatalog(note, chain, market), wanted, today, force);
    if (!plan.offers && plan.wanted.length === 0) {
      return { name: store.name, outcome: { status: "ok", products: [], urls: [] }, offers: 0, regular: 0 };
    }
    try {
      const run = await runStore(chain, market, plan, {
        today,
        stamp: stampOf(now),
        transport: this.host.transport,
        onGet: (g) => (this.active = g),
        onStep: (step) => this.step(store.id, step),
      });
      let merged: Merged = mergeRun(note, run);
      if (worthWriting(run)) {
        const written: CatalogWrite = await this.host.catalogs.update(storesText, store.id, (before) => {
          merged = mergeRun(before, run);
          return merged.catalog;
        });
        if (written === "foreign") return skipped(store.name, "foreign");
        if (written === "failed")
          return { ...merged.entry, name: store.name, outcome: { status: "error", products: [], urls: [] } };
      }
      return { ...merged.entry, name: store.name };
    } catch {
      return { name: store.name, outcome: { status: "error", products: [], urls: [] }, offers: 0, regular: 0 };
    }
  }
}
