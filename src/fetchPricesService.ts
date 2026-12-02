// "Fetch prices" in the vault (issue #238, ADR 0012 "When"): for every store of the Stores note with a `- Chain:` line, decide what is due
// (src/fetchPlan.ts), let the chain read it (src/fetchStoreRun.ts) and write the store's own note in `Preise/` through the catalog service,
// one store after the other, with progress and a cancel. A run starts only from the user's tap. Nothing here reads the clock on its own
// or starts by itself: no timer, no start-up, no background. The first-run notice is confirmed per device (`localStore`). Tested in
// tests/fetchPricesService.test.ts; the pure parts in tests/fetchPlan.test.ts and tests/fetchMerge.test.ts.

import { isLarge, largeStateOf, storesForRun, type LargeState } from "./fetchLarge";
import { autoStores, markTriedIn, triesFrom } from "./fetchAuto";
import { DeviceChoices } from "./fetchDevice";
import { currentCatalog, mergeRun, worthWriting, type Merged, type StoreRun } from "./fetchMerge";
import type { RegionConfirmations } from "./regionConfirmed";
import { RequestGate } from "./requestGate";
import { regionDue, regionStep, type RegionDeps } from "./fetchRegionStep";
import { planStore, targetOf, wantedOf, type Target } from "./fetchPlan";
import {
  IDLE,
  type ChainInUse,
  type FetchState,
  type LargeSize,
  type PricesApi,
  type RunRequest,
  type StoreProgress,
} from "./fetchProgress";
import type { RunEntry } from "./fetchStatus";
import { skipped, stampOf, type RunContext } from "./fetchRunContext";
import { bodyToday, ledgerOver, repeatable } from "./largeBudget";
import { largeSizeOf } from "./fetchLargeSize";
import { chainGet, runStore } from "./fetchStoreRun";
import type { ChainSource, KnownDocument, PdfReader } from "./chains/types";
import { readPdfText } from "./pdfText";
import type { LocalStore } from "./localStore";
import { todayIso } from "./parse";
import { isCatalogText, parseCatalog } from "./priceCatalog";
import type { CatalogWrite, PriceCatalogs } from "./priceCatalogService";
import {
  AUTO_REGULAR_BUDGET_BYTES,
  OFFER_BUDGET_BYTES,
  type BinaryTransport,
  type PriceGet,
  type Transport,
} from "./priceFetch";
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
  /** The budget of the day for a big download per file (src/largeBudget.ts), kept on this device only. */
  largeTries?: LocalStore;
  now?: () => Date;
  /** Writes a change to the Stores note (the region a Penny market has now, from the market list). */
  editStores?: (edit: StoresEdit) => Promise<unknown>;
  /** Markets whose region a search read from the chain's list in this session: no second download before the first fetch. */
  confirmedRegions?: RegionConfirmations;
  /** The transport of the requests; the real one (`requestUrl`) when absent. */
  transport?: Transport;
  /** The transport of the one big binary download (Lidl's flyer); `requestUrl` when absent. */
  binaryTransport?: BinaryTransport;
  /** Reads the text of a PDF (Lidl's flyer); Obsidian's pdf.js (src/pdfText.ts) when absent. */
  pdf?: PdfReader;
  /** Shared with the store search: only one of the two sends requests at a time. */
  gate?: RequestGate;
  /** The device is a phone or tablet (Platform.isMobile): the question before the Lidl flyer adds a word about memory. */
  mobile?: boolean;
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
  private device: DeviceChoices;
  private regionDeps: RegionDeps;

  constructor(private host: FetchHost) {
    this.gate = host.gate ?? new RequestGate();
    this.device = new DeviceChoices(host.confirmation, host.autoSwitch);
    this.regionDeps = {
      ...(host.confirmedRegions ? { confirmedRegions: host.confirmedRegions } : {}),
      ...(host.editStores ? { editStores: host.editStores } : {}),
      step: (id, step) => this.step(id, step),
      commit: (store, note, ctx, run) => this.commit(store, note, ctx, run),
    };
  }

  get mobile(): boolean {
    return this.host.mobile === true;
  }

  largeRepeat(): boolean {
    const today = todayIso((this.host.now ?? (() => new Date()))());
    return repeatable(ledgerOver(this.host.largeTries, today).read(), today);
  }

  largeBody(): boolean {
    const today = todayIso((this.host.now ?? (() => new Date()))());
    return bodyToday(ledgerOver(this.host.largeTries, today).read(), today);
  }

  /** How the stores of a big-download chain stand today (by the notes and the day's record), for choosing the stores of one run. */
  private async largeStateOf(storesText: string, day: string): Promise<(s: StoreInfo) => LargeState | undefined> {
    const texts = await this.host.catalogs.readTexts(storesText);
    const body = bodyToday(ledgerOver(this.host.largeTries, day).read(), day);
    return (s) => {
      const t = targetOf(s);
      return t?.kind === "ready" && t.chain.large ? largeStateOf(texts[s.id], t.chain, day, body) : undefined;
    };
  }

  /**
   * The size the question before the Lidl flyer names, for exactly one store (the one the button is about): the small documents are read (the shared
   * queue is held for that), nothing big. Not while a run or the store search is on (`busy`: a second tap while the host is held starts nothing).
   */
  async largeSize(store: string): Promise<LargeSize> {
    if (this.starting || this.current.running) return { kind: "busy" };
    const release = this.gate.acquire("fetch");
    if (!release) return { kind: "busy" };
    this.starting = true;
    this.cancelled = false;
    const gets = new Map<string, PriceGet>();
    this.active = gets;
    try {
      const day = todayIso((this.host.now ?? (() => new Date()))());
      const storesText = await this.host.storesText();
      const all = parseStoresNote(storesText).stores.filter((s) => s.chain);
      const stores = storesForRun(all, store, await this.largeStateOf(storesText, day));
      // A store that is unknown or no big-download one has nothing to name; one whose flyer is current has nothing to ask for.
      const known = all.find((s) => s.id === store && isLarge(s));
      if (!known) return { kind: "none" };
      if (!stores.length) return { kind: "current" };
      return await largeSizeOf(
        stores.find((s) => s.id === store) ?? stores[0],
        (chain) => this.getOf(chain, gets).budget(OFFER_BUDGET_BYTES),
        ledgerOver(this.host.largeTries, day),
      );
    } catch {
      return { kind: "error" };
    } finally {
      this.active = new Map();
      this.starting = false;
      release();
    }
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

  confirmed = (): boolean => this.device.confirmed();
  confirm = (auto = false): void => this.device.confirm(auto);
  autoOn = (): boolean => this.device.autoOn();
  /** The switch as the device stores it (shown in the settings); an automatic try also needs the confirmation (`autoOn`). */
  autoChosen = (): boolean => this.device.autoChosen();
  autoStored = (): boolean | undefined => this.device.autoStored();
  setAuto = (on: boolean): void => this.device.setAuto(on);

  async auto(): Promise<void> {
    if (!this.autoOn() || this.closed) return;
    // Offline: nothing is tried and nothing is recorded.
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    // A try that is already starting or reading the notes stays the only one (a second one would drop the user's tap that waits for it).
    if (this.starting || this.autoPre) return;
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
      if (t?.kind === "ready" && !t.chain.large && !seen.has(t.chain.id))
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
    const since = (this.host.now ?? (() => new Date()))().getTime();
    // `late` is the same download as `flyer`, still running: its seconds go on counting from the start.
    this.set({
      ...this.current,
      stores: this.current.stores.map((s) =>
        s.id === id ? { ...s, step, since: step === "late" ? (s.since ?? since) : since } : s,
      ),
    });
  }

  /** Fetches for every store with a chain, one after the other. Does nothing while a run is on (also not between the tap and the first state). */
  async run(request: RunRequest = {}): Promise<void> {
    // The big download is never automatic, on any device: nothing is asked, whatever a caller passes.
    if (request.large !== undefined && request.auto) return;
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
      const day = todayIso((this.host.now ?? (() => new Date()))());
      const loaded = await this.load(request, day);
      if (!loaded) return;
      const { storesText, items, choices, stores } = loaded;
      let { texts } = loaded;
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
        pdf: this.host.pdf ?? readPdfText,
      };
      for (const s of stores) {
        if (this.cancelled) entries.push(skipped(s.name, "cancelled"));
        else {
          if (ctx.auto) markTriedIn(this.host.autoTries, s.id, day);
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

  /**
   * What a run works on: the stores with a chain, the wanted items and the user's product choices. An automatic try keeps only the stores the
   * rules of src/fetchAuto.ts allow (and reads the notes for that); with none, or when the user's tap took over, there is nothing to run.
   */
  private async load(request: RunRequest, day: string) {
    const [storesText, shopping] = await Promise.all([this.host.storesText(), this.host.shoppingText()]);
    // The stores of big-download chains (Lidl) only on the user's own tap with the size shown (`request.large`), never in an automatic try.
    let stores = storesForRun(
      parseStoresNote(storesText).stores.filter((s) => s.chain),
      request.large,
      request.large === undefined ? undefined : await this.largeStateOf(storesText, day),
    );
    // A tap that names a store that is gone or current (the note changed since the button was drawn) runs nothing.
    if (request.large !== undefined && !stores.length) return undefined;
    const items = wantedOf(shopItemsFromList(shopping));
    const choices = parseProductChoices(storesText);
    let texts: Record<string, string> | undefined;
    if (request.auto) {
      texts = await this.host.catalogs.readTexts(storesText);
      stores = autoStores(stores, texts, items, day, triesFrom(this.host.autoTries, day), choices);
      if (!stores.length || this.abandonAuto) return undefined;
    }
    return { storesText, stores, items, choices, texts };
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
      const get = this.getOf(chain, ctx.gets);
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
      if (plan.offers && regionDue(chain, market, note, today, this.host.confirmedRegions)) {
        const step = await regionStep(this.regionDeps, store, note, ctx, { chain, market, today, stamp }, get);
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
        ...(chain.large ? { ledger: ledgerOver(this.host.largeTries, today) } : {}),
        onStep: (step) => this.step(store.id, step),
      });
      return await this.commit(store, note, ctx, run);
    } catch {
      return { name: store.name, outcome: { status: "error", products: [], urls: [] }, offers: 0, regular: 0 };
    }
  }

  /** The guarded fetch of a chain for this run: made once, shared by the stores of the chain. */
  private getOf(chain: ChainSource, gets: Map<string, PriceGet>): PriceGet {
    let get = gets.get(chain.id);
    if (!get) {
      get = chainGet(chain, this.host.transport, this.gate.pace, this.host.binaryTransport);
      gets.set(chain.id, get);
      if (this.cancelled) get.cancel();
    }
    return get;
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
