// "Fetch prices" in the vault (issue #238, ADR 0012 "When", D1): for every chain in use of the Stores note (a chain with a used stop, src/chainUse.ts),
// decide what is due (src/fetchPlan.ts), let the chain read its one representative market (src/fetchChainRun.ts) and write the chain's own note in
// `Preise/` through the catalog service, one chain after the other, with progress and a cancel. A run starts only from the user's tap (or the
// automatic try the rules of src/fetchAuto.ts allow). Nothing here reads the clock on its own or starts by itself: no timer, no start-up, no
// background. The first-run notice is confirmed per device (`localStore`). Tested in tests/fetchPricesService.test.ts; the pure parts in
// tests/fetchPlan.test.ts and tests/fetchMerge.test.ts.

import { chainsWithOldNotes } from "./chainNotes";
import { chainTargets, searchesOfText } from "./chainUse";
import { closedEntry, idleAnswer, isLarge, largeStatesOf, targetsForRun } from "./fetchLarge";
import { autoChains, markTriedIn, triesFrom } from "./fetchAuto";
import { DeviceChoices } from "./fetchDevice";
import type { RegionConfirmations } from "./regionConfirmed";
import { RequestGate } from "./requestGate";
import type { RegionDeps } from "./fetchRegionStep";
import { keyChoices, keyerOf } from "./chainKeys";
import { headersOf } from "./fetchMerge";
import { wantedOf } from "./fetchPlan";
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
import { referenceItems, referenceTarget } from "./fetchReference";
import { shopItemsFromList } from "./shopPlanItems";
import type { ShopSettings } from "./shopPrices";
import { parseProductChoices } from "./productChoices";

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
  /** Shared with the store search: only one of the two sends requests at a time. */
  gate?: RequestGate;
  /** The setting "Fetch reference prices" (ADR 0012 D9): also read Aldi Nord's regular prices for the items no chain of the plan prices, without an Aldi Nord store. Unset: off. */
  reference?: () => boolean;
  /** The plan's settings (maximum of stores, cost, app prices): the set of items without a price is the one the plan page shows. Unset: the defaults. */
  shopSettings?: () => ShopSettings;
  /** The record of the last store searches kept on this device (src/searchState.ts): the items asked for as reference are those the plan page lacks with the same candidates. Unset: none. */
  searchRecord?: () => unknown;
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
      step: (id, step) => this.step(id, step),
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
      const all = chainTargets(storesText, headersOf(texts), day, false, this.searches(storesText));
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

  /** The device's answers of the store searches for the place of this Stores note (src/searchState.ts). */
  searches(storesText: string) {
    return searchesOfText(this.host.searchRecord?.(), storesText);
  }

  /** `catalogs` are the texts of the chains' notes (chain id to text), the ones a run reads: they decide, as in the run, whether a chain without a market is a target. */
  chainsInUse(storesText: string, catalogs: Record<string, string | undefined> = {}): ChainInUse[] {
    const day = todayIso((this.host.now ?? (() => new Date()))());
    const targets = chainTargets(storesText, headersOf(catalogs), day, false, this.searches(storesText));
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

  /** Fetches for every chain in use, one after the other. Does nothing while a run is on (also not between the tap and the first state). */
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
      for (const t of targets) {
        if (this.cancelled) entries.push(skipped(t.name, "cancelled"));
        else {
          if (t.reference) {
            // After the chains of this run: only what no chain of the plan prices with the notes they just wrote (ADR 0012 D9).
            ctx.referenceWanted = await this.referenceAfter(day);
            if (!ctx.referenceWanted.length) {
              entries.push(skipped(t.name, "nothingToAsk"));
              this.step(t.id, "done");
              continue;
            }
          }
          if (ctx.auto) markTriedIn(this.host.autoTries, t.id, day);
          entries.push(
            await fetchChain(this.deps, t, t.reference ? await this.freshNote(t.id) : (texts[t.id] ?? ""), ctx),
          );
        }
        this.step(t.id, "done");
      }
    } finally {
      this.active = new Map();
      this.starting = false;
      if (shown) this.set({ running: false, stores: this.current.stores, entries });
      release();
    }
  }

  private async freshNote(id: string): Promise<string> {
    return (await this.host.catalogs.readTexts())[id] ?? "";
  }

  /** The items still without a price in the plan, from the notes as the chains of this run left them. */
  private async referenceAfter(day: string): Promise<ReturnType<typeof wantedOf>> {
    const [storesText, shopping, texts] = await Promise.all([
      this.host.storesText(),
      this.host.shoppingText(),
      this.host.catalogs.readTexts(),
    ]);
    return referenceItems(shopping, storesText, texts, day, this.host.shopSettings?.(), this.host.searchRecord?.());
  }

  /**
   * What a run works on: the chains in use, the wanted items and the user's product choices (read as the chains'). An automatic try keeps only the
   * chains the rules of src/fetchAuto.ts allow; with none, or when the user's tap took over, there is nothing to run.
   */
  private async load(request: RunRequest, day: string) {
    const [storesText, shopping, texts, old] = await Promise.all([
      this.host.storesText(),
      this.host.shoppingText(),
      this.host.catalogs.readTexts(),
      this.host.catalogs.readOld(),
    ]);
    const migrate = chainsWithOldNotes(old, texts);
    // The chains of big downloads (Lidl) only on the user's own tap with the size shown (`request.large`), never in an automatic try.
    const largeTries = ledgerOver(this.host.largeTries, day).read();
    const all = chainTargets(storesText, headersOf(texts), day, request.force === true, this.searches(storesText));
    const states = request.large === undefined ? undefined : largeStatesOf(texts, largeTries, day);
    let targets = targetsForRun(all, request.large, states);
    // A tap that names a chain that is gone, current or closed for today (the note or the day changed since the button was drawn) runs nothing and makes no request; a closed day says so.
    if (request.large !== undefined && !targets.length) {
      const entry = states && closedEntry(all, request.large, states, largeTries, day);
      if (entry) this.set({ running: false, stores: [], entries: [entry] });
      return undefined;
    }
    const items = wantedOf(shopItemsFromList(shopping));
    const choices = keyChoices(parseProductChoices(storesText), keyerOf(storesText));
    // The reference target (ADR 0012 D9): Aldi Nord's regular prices for the items no chain of the plan prices, only when the setting is on and never in a run of the big download.
    const ref = request.large === undefined ? referenceTarget(this.referenceAllowed(), targets) : undefined;
    // What the plan lacks before the run: it only decides whether the reference target takes part; the items it asks for are worked out after the chains (`wantedAfter`).
    const referenceWanted = ref
      ? referenceItems(shopping, storesText, texts, day, this.host.shopSettings?.(), this.host.searchRecord?.())
      : [];
    // With nothing lacking before the run the target still takes part in the user's own tap, so the summary ends with its line (`nothingToAsk`, no request); an automatic try keeps it out.
    if (ref && (referenceWanted.length || !request.auto)) targets = [...targets, ref];
    if (request.auto) {
      const tries = triesFrom(this.host.autoTries, day);
      const plain = targets.filter((t) => !t.reference);
      const kept = autoChains(plain, texts, items, day, tries, choices, migrate);
      const keptRef =
        ref && referenceWanted.length && targets.includes(ref)
          ? autoChains([ref], texts, referenceWanted, day, tries, choices, migrate, { regularOnly: true })
          : [];
      targets = [...kept, ...keptRef];
      if (!targets.length || this.abandonAuto) return undefined;
    }
    return { targets, items, referenceWanted, choices, texts, migrate };
  }
}
