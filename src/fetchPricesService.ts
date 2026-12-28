// "Fetch prices" in the vault (issue #238, ADR 0012 "When", D1): for every chain in use of the Stores note (a chain with a used stop, src/chainUse.ts),
// decide what is due (src/fetchPlan.ts), let the chain read its one representative market (src/fetchChainRun.ts) and write the chain's own note in
// `Preise/` through the catalog service, the chains side by side (src/fetchSideBySide.ts), with progress and a cancel. A run starts only from the user's tap (or the
// automatic try the rules of src/fetchAuto.ts allow). Nothing here reads the clock on its own or starts by itself: no timer, no start-up, no
// background. The first-run notice is confirmed per device (`localStore`). Tested in tests/fetchPricesService.test.ts; the pure parts in
// tests/fetchPlan.test.ts and tests/fetchMerge.test.ts.

import { holdOver } from "./largeBudget";
import { visitedOf } from "./fetchVisited";
import { chainTargets, foundRegionsOfText, notFoundOfText, searchesOfText, type ChainTarget } from "./chainUse";
import { largeLeftOut, markTriedIn } from "./fetchAuto";
import { DeviceChoices } from "./fetchDevice";
import { RequestGate, type GateView } from "./requestGate";
import type { RegionDeps } from "./fetchRegionStep";
import { headersOf } from "./fetchMerge";
import {
  IDLE,
  type ChainInUse,
  type FetchState,
  type PricesApi,
  type RequestEvent,
  type RunRequest,
  type StoreProgress,
} from "./fetchProgress";
import type { RunEntry } from "./fetchStatus";
import { deferred, errorLine, skipped, type RunContext } from "./fetchRunContext";
import { commitChain, fetchChain, type StepDeps } from "./fetchChainStep";
import { readPdfText } from "./pdfText";
import { todayIso } from "./parse";
import type { PriceGet } from "./priceFetch";
import { withRequest, withStep } from "./fetchCounts";
import { Tell } from "./fetchTell";
import { referenceTarget } from "./fetchReference";
import { runSideBySide } from "./fetchSideBySide";
import { freshNote, loadRun, referenceAfter } from "./fetchRunLoad";
import type { FetchHost } from "./fetchHost";
import { ownValue } from "./ownKeys";

export type { FetchHost };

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
      host.largeConfirmation,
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
      step: (id, step, later, mb) => this.step(id, step, later, mb),
      request: (id, event) => this.counted(id, event),
      closed: () => this.closed,
      cancelled: () => this.cancelled,
    };
  }

  get mobile(): boolean {
    return this.host.mobile === true;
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
    // Only a run that is on counts: the lines of the last run stay as they were (the store search sends requests too).
    if (!this.current.running || !this.current.stores.some((s) => s.id === id)) return;
    this.current = { ...this.current, stores: withRequest(this.current.stores, id, event) };
    this.tell.tell(true);
  }

  /** The notice was confirmed in its current version; with `large` (a Lidl store is in use) also with the paragraph about the Lidl flyer, else it is shown again (#676). */
  confirmed = (large = false): boolean => this.device.confirmed() && (!large || this.device.largeConfirmed());
  confirm = (auto = false, reference?: boolean, large = false): void => this.device.confirm(auto, reference, large);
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
  appPrices = (): boolean => this.host.shopSettings?.().includeAppOnly !== false;
  autoOn = (): boolean => this.device.autoOn();
  /** The chains an automatic try on this device leaves out today, so the bar promises them no try. */
  autoLeavesOut = (day: string) =>
    largeLeftOut(
      { mobile: this.mobile, largeConfirmed: this.device.largeConfirmed(), hold: holdOver(this.host.largeHold) },
      day,
    );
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

  /** The markets the default plan visits (src/fetchVisited.ts): what a run without the page's own plan asks. */
  visited(shoppingText: string, storesText: string, catalogs: Record<string, string | undefined> = {}) {
    return visitedOf(
      this.host,
      undefined,
      shoppingText,
      storesText,
      catalogs,
      todayIso((this.host.now ?? (() => new Date()))()),
    );
  }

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
      t.chain ? [{ name: t.name, hosts: [...t.chain.hosts], ...(t.chain.large ? { large: true as const } : {}) }] : [],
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

  private step(id: string, step: StoreProgress["step"], later?: boolean, mb?: number): void {
    const since = (this.host.now ?? (() => new Date()))().getTime();
    // `late` is the same download as `flyer`, still running: its seconds go on counting from the start.
    this.set({
      ...this.current,
      stores: withStep(this.current.stores, id, {
        step,
        since,
        ...(later !== undefined ? { later } : {}),
        ...(mb !== undefined ? { mb } : {}),
      }),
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
          t.reference ? await freshNote(this.host, t.id) : (ownValue(texts, t.id) ?? ""),
          ctx,
        );
      }
    }
    // A listener that throws at the end must not turn a chain that is finished (and written) into a failure.
    try {
      this.step(t.id, "done");
    } catch {
      /* the line of the chain is what counts */
    }
    return entry;
  }

  /** Fetches for every chain in use, side by side (each host one request at a time). Does nothing while a run is on (also not between the tap and the first state). */
  async run(request: RunRequest = {}): Promise<void> {
    // The price comparison is off (ADR 0020): no run of any kind, the user's tap and the automatic try alike.
    if (!this.host.enabled()) return;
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
        largeConfirmed: this.device.largeConfirmed(),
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
      };
      // The chains side by side, the cheapest first (src/fetchSideBySide.ts); the reference step after all of them (ADR 0012 D9). The one big file (Lidl's
      // flyer) is downloaded when the other chains are done (`afterOthers`), the requests of all chains start at once as before.
      // A chain whose own code throws before it asked anything (a listener, a storage error) becomes an error line; the lines of the other chains stay.
      const failed = (t: ChainTarget): RunEntry => {
        try {
          this.step(t.id, "done");
        } catch {
          /* the listener that threw is the reason we are here; the line below is what counts */
        }
        return errorLine(t.name);
      };
      const isOther = (t: ChainTarget): boolean => !t.reference && t.chain?.large === undefined;
      let waiting = targets.filter(isOther).length;
      const others = deferred();
      // Without another chain there is nothing to wait for.
      if (waiting > 0) ctx.afterOthers = others.promise;
      const one = async (t: ChainTarget) => {
        try {
          return await this.runTarget(t, texts, ctx, day);
        } catch {
          return failed(t);
        } finally {
          if (isOther(t) && --waiting === 0) others.resolve();
        }
      };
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
