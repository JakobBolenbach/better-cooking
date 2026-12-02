// "Fetch prices" in the vault (issue #238, ADR 0012 "When"): for every store of the Stores note with a `- Chain:` line, decide what is due
// (src/fetchPlan.ts), let the chain read it (src/fetchStoreRun.ts) and write the store's own note in `Preise/` through the catalog service,
// one store after the other, with progress and a cancel. A run starts only from the user's tap. Nothing here reads the clock on its own
// or starts by itself: no timer, no start-up, no background. The first-run notice is confirmed per device (`localStore`). Tested in
// tests/fetchPricesService.test.ts; the pure parts in tests/fetchPlan.test.ts and tests/fetchMerge.test.ts.

import { autoStores, readAutoSwitch, readTries, type AutoTries } from "./fetchAuto";
import { currentCatalog, mergeRun, previousCatalog, worthWriting, type Merged, type StoreRun } from "./fetchMerge";
import type { RegionConfirmations } from "./regionConfirmed";
import { RequestGate } from "./requestGate";
import { checkRegion, needsRegionCheck, regionTrusted } from "./fetchRegion";
import { planStore, targetOf, wantedOf, type Target } from "./fetchPlan";
import {
  IDLE,
  type ChainInUse,
  type FetchState,
  type PricesApi,
  type RunRequest,
  type StoreProgress,
} from "./fetchProgress";
import { skipped, stampOf, type RunContext } from "./fetchRunContext";
import { failedOutcome, type RunEntry } from "./fetchStatus";
import { chainGet, runStore } from "./fetchStoreRun";
import type { ChainOutcome, ChainSource, Get, Market } from "./chains/types";
import type { LocalStore } from "./localStore";
import { todayIso } from "./parse";
import { isCatalogText, parseCatalog } from "./priceCatalog";
import type { CatalogWrite, PriceCatalogs } from "./priceCatalogService";
import { AUTO_REGULAR_BUDGET_BYTES, OFFER_BUDGET_BYTES, type PriceGet, type Transport } from "./priceFetch";
import { shopItemsFromList } from "./shopPlanItems";
import { parseProductChoices } from "./productChoices";
import type { StoresEdit } from "./storesEdit";
import { parseStoresNote, type StoreInfo } from "./storesNote";

/** What the service needs from the plugin. */
export interface FetchHost {
  shoppingText: () => Promise<string>;
  storesText: () => Promise<string>;
  catalogs: Pick<PriceCatalogs, "readTexts" | "update">;
  /** Where "the first-run notice was confirmed" is kept: this device and vault, not synchronised. */
  confirmation: LocalStore;
  /** The switch "fetch automatically when I open the plan" of this device (a stored `true` is on), and the day of the last automatic try per store id. Unset: no automatic fetch. */
  autoSwitch?: LocalStore;
  autoTries?: LocalStore;
  now?: () => Date;
  /** Writes a change to the Stores note (the region a Penny market has now, from the market list). */
  editStores?: (edit: StoresEdit) => Promise<unknown>;
  /** Markets whose region a search read from the chain's list in this session: no second download before the first fetch. */
  confirmedRegions?: RegionConfirmations;
  /** The transport of the requests; the real one (`requestUrl`) when absent. */
  transport?: Transport;
  /** Shared with the store search: only one of the two sends requests at a time. */
  gate?: RequestGate;
}

export class PriceFetcher implements PricesApi {
  private current: FetchState = IDLE;
  private listeners = new Set<() => void>();
  private cancelled = false;
  /** Set at once by `run`, before anything is awaited: a second tap cannot start a second run. */
  private starting = false;
  /** The automatic try while it still reads the notes (nothing shown yet): a tap of the user's own ends it and goes first. */
  private autoPre: Promise<void> | null = null;
  private abandonAuto = false;
  /** The plugin is unloading: what is still on stops and nothing more is written. */
  private closed = false;
  private active = new Map<string, PriceGet>();

  private gate: RequestGate;

  constructor(private host: FetchHost) {
    this.gate = host.gate ?? new RequestGate();
  }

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

  confirm(auto = false): void {
    try {
      this.host.confirmation.save(true);
    } catch {
      /* the notice is shown again next time */
    }
    this.setAuto(auto);
  }

  autoOn(): boolean {
    try {
      return this.confirmed() && readAutoSwitch(this.host.autoSwitch?.load());
    } catch {
      return false;
    }
  }

  /** The switch as the device stores it (shown in the settings); an automatic try also needs the confirmation (`autoOn`). */
  autoChosen(): boolean {
    try {
      return readAutoSwitch(this.host.autoSwitch?.load());
    } catch {
      return false;
    }
  }

  autoStored(): boolean | undefined {
    try {
      const v: unknown = this.host.autoSwitch?.load();
      return typeof v === "boolean" ? v : undefined;
    } catch {
      return undefined;
    }
  }

  setAuto(on: boolean): void {
    try {
      this.host.autoSwitch?.save(on);
    } catch {
      /* stays as it was */
    }
  }

  /** The tries of today on this device. */
  private triesOf(today: string): AutoTries {
    try {
      return readTries(this.host.autoTries?.load(), today);
    } catch {
      return {};
    }
  }

  private markTried(id: string, today: string): void {
    try {
      this.host.autoTries?.save({ ...this.triesOf(today), [id]: today });
    } catch {
      /* the note's last attempt still holds the store for the day */
    }
  }

  async auto(): Promise<void> {
    if (!this.autoOn() || this.closed) return;
    // Offline: nothing is tried and nothing is recorded.
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    this.abandonAuto = false;
    const attempt = this.run({ auto: true }).catch(() => {
      /* an automatic try never shows an error; the button does */
    });
    this.autoPre = attempt;
    try {
      await attempt;
    } finally {
      if (this.autoPre === attempt) this.autoPre = null;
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
    for (const g of this.active.values()) g.cancel();
  }

  /** The plugin unloads: ends a run that is on, and no note is written after it. */
  stop(): void {
    this.closed = true;
    this.cancel();
  }

  private step(id: string, step: StoreProgress["step"]): void {
    this.set({ ...this.current, stores: this.current.stores.map((s) => (s.id === id ? { ...s, step } : s)) });
  }

  /** Fetches for every store with a chain, one after the other. Does nothing while a run is on (also not between the tap and the first state). */
  async run(request: RunRequest = {}): Promise<void> {
    if (this.starting && this.autoPre && !this.current.running && !request.auto) {
      // The user's tap came while an automatic try was still reading the notes: the tap wins, the automatic try is dropped.
      this.abandonAuto = true;
      await this.autoPre;
      return this.run(request);
    }
    if (this.starting || this.current.running) return;
    const release = this.gate.acquire("fetch");
    if (!release) return;
    this.starting = true;
    this.cancelled = false;
    const gets = new Map<string, PriceGet>();
    this.active = gets;
    const entries: RunEntry[] = [];
    let shown = false;
    try {
      const [storesText, shopping] = await Promise.all([this.host.storesText(), this.host.shoppingText()]);
      let stores = parseStoresNote(storesText).stores.filter((s) => s.chain);
      const items = wantedOf(shopItemsFromList(shopping));
      const choices = parseProductChoices(storesText);
      let texts: Record<string, string> | undefined;
      const day = todayIso((this.host.now ?? (() => new Date()))());
      if (request.auto) {
        // Only the stores the rules of an automatic try allow; when none, nothing is shown and nothing changes.
        texts = await this.host.catalogs.readTexts(storesText);
        stores = autoStores(stores, texts, items, day, this.triesOf(day), choices);
        if (!stores.length || this.abandonAuto) return;
      }
      shown = true;
      this.set({
        running: true,
        stores: stores.map((s) => ({ id: s.id, name: s.name, step: "waiting" })),
        entries: this.current.entries,
      });
      texts ??= await this.host.catalogs.readTexts(storesText);
      const ctx: RunContext = {
        storesText,
        wanted: items,
        choices,
        force: request.force === true,
        auto: request.auto === true,
        gets,
        offerCache: new Map(),
        lists: new Map(),
        listGets: new Map(),
      };
      for (const s of stores) {
        if (this.cancelled) entries.push(skipped(s.name, "cancelled"));
        else {
          if (ctx.auto) this.markTried(s.id, day);
          entries.push(await this.store(s, texts[s.id] ?? "", ctx));
        }
        this.step(s.id, "done");
      }
    } finally {
      this.active = new Map();
      this.starting = false;
      if (shown) this.set({ running: false, stores: this.current.stores, entries });
      release();
    }
  }

  /** One store: the line for the summary. A failure of any part of it is that store's line, never the run's end. */
  private async store(store: StoreInfo, note: string, ctx: RunContext): Promise<RunEntry> {
    const target: Target | undefined = targetOf(store);
    if (!target) return skipped(store.name, "unavailable");
    if (target.kind === "unknown") return skipped(store.name, "unavailable");
    if (target.kind === "noMarket") return skipped(store.name, "noMarket");
    if (note.trim() && !parseCatalog(note).ok && !isCatalogText(note)) return skipped(store.name, "foreign");
    const { chain } = target;
    const now = (this.host.now ?? (() => new Date()))();
    const today = todayIso(now);
    const stamp = stampOf(now);
    try {
      const get = this.getOf(chain, ctx);
      const options = { force: ctx.force, choices: ctx.choices, store: store.name };
      let market = target.market;
      let plan = planStore(chain, currentCatalog(note, chain, market), ctx.wanted, today, options);
      // After a cancel or a timeout of this chain nothing more is sent: no attempt is recorded for a store that was never asked.
      if (get.ended() && (plan.offers || plan.wanted.length > 0)) return skipped(store.name, "cancelled");
      // The region is looked up only when offers are to be read, and not when this week's region is known (a fetch of this week, or a search).
      if (plan.offers && this.regionDue(chain, market, note, today)) {
        const step = await this.regionStep(store, note, ctx, { chain, market, today, stamp }, get);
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
        onStep: (step) => this.step(store.id, step),
      });
      return await this.commit(store, note, ctx, run);
    } catch {
      return { name: store.name, outcome: { status: "error", products: [], urls: [] }, offers: 0, regular: 0 };
    }
  }

  /** The guarded fetch of a chain for this run: made once, shared by the stores of the chain. */
  private getOf(chain: ChainSource, ctx: RunContext): PriceGet {
    let get = ctx.gets.get(chain.id);
    if (!get) {
      get = chainGet(chain, this.host.transport, this.gate.pace);
      ctx.gets.set(chain.id, get);
      if (this.cancelled) get.cancel();
    }
    return get;
  }

  /** Does the market's region have to be read from the chain's list before offers are fetched? */
  private regionDue(chain: ChainSource, market: Market | null, note: string, today: string): boolean {
    if (!market || !needsRegionCheck(chain)) return false;
    return !regionTrusted(previousCatalog(note), market, today) && !this.host.confirmedRegions?.has(market, today);
  }

  /** The market list of a chain, with a byte budget of its own, read once per run however many stores of the chain there are. */
  private listGet(chain: ChainSource, get: PriceGet, ctx: RunContext): Get {
    let own = ctx.listGets.get(chain.id);
    if (!own) {
      const budget = get.budget(OFFER_BUDGET_BYTES);
      own = (address, options) => {
        const key = `${chain.id}|${address}`;
        let answer = ctx.lists.get(key);
        if (!answer) {
          answer = budget(address, options);
          ctx.lists.set(key, answer);
        }
        return answer;
      };
      ctx.listGets.set(chain.id, own);
    }
    return own;
  }

  /** The region step before offers: the market to fetch for, or the line of a store that is not fetched (its attempt is recorded where it counts). */
  private async regionStep(
    store: StoreInfo,
    note: string,
    ctx: RunContext,
    at: { chain: ChainSource; market: Market | null; today: string; stamp: string },
    get: PriceGet,
  ): Promise<{ market: Market | null } | { entry: RunEntry }> {
    const checked = await this.checkedMarket(store, at.chain, at.market, get, ctx, at.today);
    if ("market" in checked || "entry" in checked) return checked;
    if ("noPostcode" in checked) return { entry: skipped(store.name, "noMarket") };
    const run: StoreRun = {
      ...at,
      wanted: [],
      ...("gone" in checked ? { unlisted: true } : { offers: checked.failed }),
    };
    const entry = await this.commit(store, note, ctx, run);
    return { entry: "gone" in checked && !entry.skipped ? { ...entry, skipped: "marketGone" } : entry };
  }

  /**
   * The market to fetch for. A Penny region is accepted only from the market list (src/fetchRegion.ts); another region there is used and
   * written to the Stores note, and the market is remembered as confirmed for the week (also when the fetch fails afterwards). `gone`: the
   * market is not in the list: recorded as the attempt with the result `unlisted`, shown as "market not found, search again", and not looked
   * up again today (`entry`: the same, already recorded). `noPostcode`: the label has no postcode, nothing was asked, no attempt is recorded.
   * `failed`: the list was refused or could not be read, recorded like a failed fetch.
   */
  private async checkedMarket(
    store: StoreInfo,
    chain: ChainSource,
    market: Market | null,
    get: PriceGet,
    ctx: RunContext,
    today: string,
  ): Promise<
    { market: Market | null } | { entry: RunEntry } | { failed: ChainOutcome } | { gone: true } | { noPostcode: true }
  > {
    if (!market) return { market };
    // Not in the list earlier today: the attempt is in the note, and the 4 MB list is not read again on every tap.
    if (this.host.confirmedRegions?.isGone(market, today)) return { entry: skipped(store.name, "marketGone") };
    this.step(store.id, "offers");
    try {
      const r = await checkRegion(chain, market, this.listGet(chain, get, ctx));
      if (r.kind === "noPostcode") return { noPostcode: true };
      if (r.kind === "unknown") {
        this.host.confirmedRegions?.markGone(market, today);
        return { gone: true };
      }
      const fresh = r.market;
      this.host.confirmedRegions?.mark(fresh, today);
      if (r.kind === "changed" && fresh.region)
        await this.host.editStores?.({
          kind: "marketRegion",
          name: store.name,
          id: fresh.id,
          region: fresh.region,
          ...(fresh.nextRegion ? { nextRegion: fresh.nextRegion } : {}),
        });
      return { market: fresh };
    } catch (e) {
      return { failed: failedOutcome(e, get.stats().urls) };
    }
  }

  /** Writes the note of a store for a run (through the catalog service) and gives the line for the summary. */
  private async commit(store: StoreInfo, note: string, ctx: RunContext, run: StoreRun): Promise<RunEntry> {
    let merged: Merged = mergeRun(note, run);
    if (!this.closed && worthWriting(run)) {
      const written: CatalogWrite = await this.host.catalogs.update(ctx.storesText, store.id, (before) => {
        merged = mergeRun(before, run);
        return merged.catalog;
      });
      if (written === "foreign") return skipped(store.name, "foreign");
      if (written === "failed")
        return { ...merged.entry, name: store.name, outcome: { status: "error", products: [], urls: [] } };
    }
    return { ...merged.entry, name: store.name };
  }
}
