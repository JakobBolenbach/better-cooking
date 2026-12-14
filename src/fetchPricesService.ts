// "Fetch prices" in the vault (issue #238, ADR 0012 "When", D1): for every chain in use of the Stores note (a chain with a used stop, src/chainUse.ts),
// decide what is due (src/fetchPlan.ts), let the chain read its one representative market (src/fetchChainRun.ts) and write the chain's own note in
// `Preise/` through the catalog service, the chains side by side (src/fetchSideBySide.ts), with progress and a cancel. A run starts only from the user's tap (or the
// automatic try the rules of src/fetchAuto.ts allow). Nothing here reads the clock on its own or starts by itself: no timer, no start-up, no
// background. The first-run notice is confirmed per device (`localStore`). Tested in tests/fetchPricesService.test.ts; the pure parts in
// tests/fetchPlan.test.ts and tests/fetchMerge.test.ts.

import { chainsWithOldNotes } from "./chainNotes";
import { chainTargets, foundRegionsOfText, notFoundOfText, searchesOfText, type ChainTarget } from "./chainUse";
import { idleAnswer, isLarge, largeStatesOf, targetsForRun } from "./fetchLarge";
import { markTriedIn } from "./fetchAuto";
import { DeviceChoices } from "./fetchDevice";
import type { RegionConfirmations } from "./regionConfirmed";
import { RequestGate, type GateView } from "./requestGate";
import type { RegionDeps } from "./fetchRegionStep";
import { headersOf } from "./fetchMerge";
import {
  IDLE,
  type ChainInUse,
  type FetchState,
  type LargeSize,
  type PricesApi,
  type RequestEvent,
  type RunRequest,
  type StoreProgress,
} from "./fetchProgress";
import type { RunEntry } from "./fetchStatus";
import { skipped, type RunContext } from "./fetchRunContext";
import { closedToday, ledgerOver } from "./largeBudget";
import { largeSizeOf } from "./fetchLargeSize";
import { commitChain, fetchChain, getOf, type StepDeps } from "./fetchChainStep";
import type { PdfReader } from "./chains/types";
import { readPdfText } from "./pdfText";
import type { LocalStore } from "./localStore";
import { todayIso } from "./parse";
import type { PriceCatalogs } from "./priceCatalogService";
import { OFFER_BUDGET_BYTES, type BinaryTransport, type PriceGet, type Transport } from "./priceFetch";
import { withRequest, withStep } from "./fetchCounts";
import { Tell } from "./fetchTell";
import { referenceTarget } from "./fetchReference";
import { runSideBySide } from "./fetchSideBySide";
import { freshNote, loadRun, referenceAfter } from "./fetchRunLoad";
import type { ShopSettings } from "./shopPrices";

/** What the service needs from the plugin. */
export interface FetchHost {
  shoppingText: () => Promise<string>;
  storesText: () => Promise<string>;
  catalogs: Pick<PriceCatalogs, "readTexts" | "readOld" | "update">;
  /** Where "the first-run notice was confirmed" is kept: this device and vault, not synchronised. */
  confirmation: LocalStore;
  /** The switch "fetch automatically when I open the plan" of this device (a stored `true` is on), and the day of the last automatic try per chain id. Unset: no automatic fetch. */
  autoSwitch?: LocalStore;
  /** Where "the box for reference prices was ticked" is kept: this device and vault, not synchronised (ADR 0012 D9). Unset: never asked, no reference request. */
  referenceConfirmation?: LocalStore;
  /** Where the version of the confirmed notice is kept (src/fetchDevice.ts, NOTICE_VERSION). Unset: the confirmation alone counts. */
  hostsConfirmation?: LocalStore;
  autoTries?: LocalStore;
  /** The budget of the day for a big download per file (src/largeBudget.ts), kept on this device only. */
  largeTries?: LocalStore;
  now?: () => Date;
  /** Markets whose region a search read from the chain's list in this session: no second download before the first fetch. */
  confirmedRegions?: RegionConfirmations;
  /** The transport of the requests; the real one (`requestUrl`) when absent. */
  transport?: Transport;
  /** The transport of the one big binary download (Lidl's flyer); `requestUrl` when absent. */
  binaryTransport?: BinaryTransport;
  /** Reads the text of a PDF (Lidl's flyer); Obsidian's pdf.js (src/pdfText.ts) when absent. */
  pdf?: PdfReader;
  /** The price comparison is on (ADR 0020, `priceComparisonOn`): while it is not, nothing is fetched and nothing is asked, whoever calls. */
  enabled: () => boolean;
  /** Shared with the store search: only one of the two sends requests at a time. */
  gate?: RequestGate;
  /** The setting "Fetch reference prices" (ADR 0012 D9): also read Aldi Nord's regular prices for the items no chain of the plan prices, without an Aldi Nord store. Unset: off. */
  reference?: () => boolean;
  /** The plan's settings (maximum of stores, cost, app prices): the set of items without a price is the one the plan page shows. Unset: the defaults. */
  shopSettings?: () => ShopSettings;
  /** The record of the last store searches kept on this device (src/searchState.ts): the items asked for as reference are those the plan page lacks with the same candidates. Unset: none. */
  searchRecord?: () => unknown;
  /** Follows the writes of that record (src/localStore.ts `watched`), so a bar drawn earlier is worked out again when a search changes the answers. Unset: no following. */
  searchWatch?: { version(): number; subscribe(fn: () => void): () => void };
  /** The device is a phone or tablet (Platform.isMobile): the question before the Lidl flyer adds a word about memory. */
  mobile?: boolean;
  /** A move of the notes is unfinished (ADR 0015, the Stores note and the prices folder are split): no fetch starts. `say` tells the user once, on their own tap. */
  moveOpen?: () => boolean;
  say?: () => void;
}

export class PriceFetcher implements PricesApi {
  private current: FetchState = IDLE;
  private tell = new Tell();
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
    this.device = new DeviceChoices(
      host.confirmation,
      host.autoSwitch,
      host.referenceConfirmation,
      host.hostsConfirmation,
    );
    this.regionDeps = {
      ...(host.confirmedRegions ? { confirmedRegions: host.confirmedRegions } : {}),
      step: (id, step) => this.step(id, step),
      commit: (target, note, run) => commitChain(this.deps, target, note, run),
    };
  }

  /** What a chain's step (src/fetchChainStep.ts) takes from the service. */
  private get deps(): StepDeps {
    return {
      host: this.host,
      gate: this.gate,
      regionDeps: this.regionDeps,
      step: (id, step, later) => this.step(id, step, later),
      request: (id, event) => this.counted(id, event),
      closed: () => this.closed,
      cancelled: () => this.cancelled,
    };
  }

  get mobile(): boolean {
    return this.host.mobile === true;
  }

  largeClosed(): boolean {
    const today = todayIso((this.host.now ?? (() => new Date()))());
    return closedToday(ledgerOver(this.host.largeTries, today).read(), today);
  }

  /**
   * The size the question before the Lidl flyer names, for exactly one chain (the one the button is about): the small documents are read (the shared
   * queue is held for that), nothing big. Not while a run or the store search is on (`busy`: a second tap while the host is held starts nothing).
   */
  async largeSize(chainId: string): Promise<LargeSize> {
    if (!this.host.enabled()) return { kind: "none" };
    if (this.starting || this.current.running) return { kind: "busy" };
    const release = this.gate.acquire("fetch");
    if (!release) return { kind: "busy" };
    this.starting = true;
    this.cancelled = false;
    const gets = new Map<string, PriceGet>();
    this.active = gets;
    try {
      const day = todayIso((this.host.now ?? (() => new Date()))());
      const [storesText, texts, old] = await Promise.all([
        this.host.storesText(),
        this.host.catalogs.readTexts(),
        this.host.catalogs.readOld(),
      ]);
      // A chain with a note per store of the beta waits for the switch: no request, no question about a download that the run would refuse.
      if (chainsWithOldNotes(old, texts).has(chainId)) return { kind: "migrate" };
      const all = chainTargets(
        storesText,
        headersOf(texts),
        day,
        false,
        this.searches(storesText),
        this.foundRegions(storesText),
      );
      const tries = ledgerOver(this.host.largeTries, day).read();
      const states = largeStatesOf(texts, tries, day);
      // A chain that is unknown or no big-download one has nothing to name; one whose flyer is current or closed for today has nothing to ask for (no request).
      const target = all.find((t) => t.id === chainId && isLarge(t));
      if (!target) return { kind: "none" };
      if (!targetsForRun(all, chainId, states).length) return idleAnswer(states(target), tries, day);
      return await largeSizeOf(
        target,
        (chain) => getOf(this.deps, chain, gets).budget(OFFER_BUDGET_BYTES),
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

  /** The shared gate as the pages see it (`PricesApi.requests`). */
  get requests(): GateView {
    return this.gate;
  }

  state(): FetchState {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    return this.tell.subscribe(listener);
  }

  private set(next: FetchState): void {
    this.current = next;
    this.tell.tell();
  }

  /** A request of a chain was sent or ended: the count of its line, drawn at most 4 times a second. */
  private counted(id: string, event: RequestEvent): void {
    // Only a run that is on counts: the lines of the last run stay as they were (a size query of the Lidl flyer sends requests too).
    if (!this.current.running || !this.current.stores.some((s) => s.id === id)) return;
    this.current = { ...this.current, stores: withRequest(this.current.stores, id, event) };
    this.tell.tell(true);
  }

  confirmed = (): boolean => this.device.confirmed();
  confirm = (auto = false, reference?: boolean): void => this.device.confirm(auto, reference);
  /** The setting "Fetch reference prices" is on and this device has not answered the box yet (neither ticked nor declined): the notice asks once (ADR 0012 D9). */
  referenceAsk = (storesText: string, catalogs?: Record<string, string | undefined>): boolean =>
    this.host.reference?.() === true &&
    !this.device.referenceAnswered() &&
    this.chainsInUse(storesText, catalogs).some((c) => c.reference === true);
  /** The reference fetch may run: the setting is on and this device ticked the separate box. */
  private referenceAllowed = (): boolean => this.host.reference?.() === true && this.device.referenceOk();
  /** This device was asked and said no: nothing is fetched, nothing is asked again; the bar offers a quiet way back. */
  referenceDeclined = (storesText: string, catalogs?: Record<string, string | undefined>): boolean =>
    this.host.reference?.() === true &&
    this.device.referenceAnswered() &&
    !this.device.referenceOk() &&
    this.chainsInUse(storesText, catalogs).some((c) => c.reference === true);
  confirmReference = (on: boolean): void => this.device.setReference(on);
  autoOn = (): boolean => this.device.autoOn();
  /** The switch as the device stores it (shown in the settings); an automatic try also needs the confirmation (`autoOn`). */
  autoChosen = (): boolean => this.device.autoChosen();
  autoStored = (): boolean | undefined => this.device.autoStored();
  setAuto = (on: boolean): void => this.device.setAuto(on);

  async auto(): Promise<void> {
    if (!this.host.enabled() || !this.autoOn() || this.closed) return;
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

  /** How often the record of the store searches was written (0 without `searchWatch`), and a call back after each write; for the bar's memo (src/ui/useSearchVersion.ts). */
  searchVersion = (): number => this.host.searchWatch?.version() ?? 0;
  watchSearches = (fn: () => void): (() => void) => this.host.searchWatch?.subscribe(fn) ?? (() => undefined);

  /** The device's answers of the store searches for the place of this Stores note (src/searchState.ts). */
  searches(storesText: string) {
    return searchesOfText(this.host.searchRecord?.(), storesText);
  }

  /** The ids the device's latest store search did not find in the chain's list, per chain (#633). */
  notFound(storesText: string) {
    return notFoundOfText(this.host.searchRecord?.(), storesText);
  }

  /** The regions the device's store searches found for the place of this Stores note (src/searchState.ts): the market's region while no prices note holds it. */
  foundRegions(storesText: string) {
    return foundRegionsOfText(this.host.searchRecord?.(), storesText);
  }

  /** `catalogs` are the texts of the chains' notes (chain id to text), the ones a run reads: they decide, as in the run, whether a chain without a market is a target. */
  chainsInUse(storesText: string, catalogs: Record<string, string | undefined> = {}): ChainInUse[] {
    const day = todayIso((this.host.now ?? (() => new Date()))());
    const targets = chainTargets(
      storesText,
      headersOf(catalogs),
      day,
      false,
      this.searches(storesText),
      this.foundRegions(storesText),
    );
    const own = targets.flatMap((t) =>
      t.chain && !t.chain.large ? [{ name: t.name, hosts: [...t.chain.hosts] }] : [],
    );
    // The reference fetch asks Aldi Nord too when no store of it is in use: the notice names it.
    const ref = referenceTarget(this.host.reference?.() === true, targets);
    return ref && ref.chain ? [...own, { name: ref.name, hosts: [...ref.chain.hosts], reference: true as const }] : own;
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

  private step(id: string, step: StoreProgress["step"], later?: boolean): void {
    const since = (this.host.now ?? (() => new Date()))().getTime();
    // `late` is the same download as `flyer`, still running: its seconds go on counting from the start.
    this.set({
      ...this.current,
      stores: withStep(this.current.stores, id, { step, since, ...(later !== undefined ? { later } : {}) }),
    });
  }

  /** One chain of a run (or the reference target): its line for the summary, and its progress step "done". Never throws for a chain's own failure. */
  private async runTarget(t: ChainTarget, texts: Record<string, string | undefined>, ctx: RunContext, day: string) {
    let entry: RunEntry;
    if (this.cancelled) entry = skipped(t.name, "cancelled");
    else {
      // The reference target asks only what no chain of the plan prices with the notes the chains of this run just wrote (ADR 0012 D9).
      if (t.reference) ctx = { ...ctx, referenceWanted: await referenceAfter(this.host, day) };
      if (t.reference && !ctx.referenceWanted.length) entry = skipped(t.name, "nothingToAsk");
      else {
        // One synchronous read and write of the device's tries: two chains marking in turn never lose each other's day.
        if (ctx.auto) markTriedIn(this.host.autoTries, t.id, day);
        entry = await fetchChain(
          this.deps,
          t,
          t.reference ? await freshNote(this.host, t.id) : (texts[t.id] ?? ""),
          ctx,
        );
      }
    }
    this.step(t.id, "done");
    return entry;
  }

  /** Fetches for every chain in use, side by side (each host one request at a time). Does nothing while a run is on (also not between the tap and the first state). */
  async run(request: RunRequest = {}): Promise<void> {
    // The price comparison is off (ADR 0020): no run of any kind, the user's tap and the automatic try alike.
    if (!this.host.enabled()) return;
    // The big download is never automatic, on any device: nothing is asked, whatever a caller passes.
    if (request.large !== undefined && request.auto) return;
    // The notes are split between two places until the command is run again: a fetch would make a second prices folder and lose the day's state.
    if (this.host.moveOpen?.()) {
      if (!request.auto) this.host.say?.();
      return;
    }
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
      const loaded = await loadRun(this.host, request, day, {
        referenceAllowed: this.referenceAllowed(),
        abandoned: () => this.abandonAuto,
        show: (state) => this.set(state),
      });
      if (!loaded) return;
      const { items, referenceWanted, choices, targets, texts, migrate } = loaded;
      shown = true;
      this.set({
        running: true,
        stores: targets.map((t) => ({ id: t.id, name: t.name, step: "waiting" })),
        entries: this.current.entries,
      });
      const ctx: RunContext = {
        wanted: items,
        referenceWanted,
        choices,
        force: request.force === true,
        auto: request.auto === true,
        gets,
        migrate,
        lists: new Map(),
        listGets: new Map(),
        pdf: this.host.pdf ?? readPdfText,
        ...(request.flyer !== undefined ? { flyer: request.flyer } : {}),
      };
      // The chains side by side, the cheapest first (src/fetchSideBySide.ts); the reference step after all of them (ADR 0012 D9).
      // A chain whose own code throws (a listener, a storage error) becomes an error line; the lines of the other chains stay.
      const failed = (t: ChainTarget): RunEntry => {
        try {
          this.step(t.id, "done");
        } catch {
          /* the listener that threw is the reason we are here; the line below is what counts */
        }
        return { name: t.name, outcome: { status: "error", products: [], urls: [] }, offers: 0, regular: 0 };
      };
      const one = (t: ChainTarget) => this.runTarget(t, texts, ctx, day).catch(() => failed(t));
      entries.push(
        ...(await runSideBySide(
          targets.filter((t) => !t.reference),
          one,
        )),
      );
      for (const t of targets.filter((x) => x.reference)) entries.push(await one(t));
    } finally {
      this.active = new Map();
      this.starting = false;
      if (shown) this.set({ running: false, stores: this.current.stores, entries });
      release();
    }
  }
}
