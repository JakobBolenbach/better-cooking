// What the price fetch shows while it runs and after it (issue #238, ADR 0012 "When"): the state of a run per store, the lines of the last
// run, and the interface the pages get (`PricesApi`, implemented by src/fetchPricesService.ts). Types only, no Obsidian.

import type { GateView } from "./requestGate";
import type { RequestCount } from "./fetchCounts";
import type { RunEntry } from "./fetchStatus";
import type { RegionsByChain, SearchState } from "./searchState";

export type Step = "waiting" | "offers" | "flyer" | "late" | "reading" | "regular" | "done";

export interface StoreProgress {
  id: string;
  name: string;
  step: Step;
  /** When the step began (ms since the epoch): the bar shows how long a download takes. */
  since?: number;
  /** When the chain's run began and, once it is done, when it ended (ms since the epoch): the bar shows the seconds the chain has run. */
  began?: number;
  until?: number;
  /** The requests of the chain so far (src/fetchCounts.ts); absent before its first request. */
  requests?: RequestCount;
  /** What is known of the chain's later parts: true when one is still planned (the regular prices after the offers), false when the part that runs is the last. Absent: unknown. */
  later?: boolean;
}

/** What the guarded fetch tells per request (the progress of the bar, src/fetchCounts.ts): sent (with the hint of the chain) and done (with the answer time when an answer came). */
export type RequestEvent =
  { phase: "sent"; ahead?: number | undefined; open?: true | undefined } | { phase: "done"; ms?: number };

export interface FetchState {
  running: boolean;
  /** The stores of the run in order, with where each is. Empty when no run has started. */
  stores: StoreProgress[];
  /** The lines of the last run (one per store); null before the first run of this session. */
  entries: RunEntry[] | null;
}

/** A chain a run would ask: its name and the hosts it may reach (the first-run notice lists them). */
export interface ChainInUse {
  name: string;
  hosts: string[];
  /** The chain is only asked for reference prices (the setting "Fetch reference prices"), not because a store of it is in use. */
  reference?: true;
}

export interface RunRequest {
  /** "Fetch again": ignore freshness and remembered misses. */
  force?: boolean;
  /**
   * Fetch the chain with one big download (Lidl's flyer, `ChainSource.large`), by its id; no other. Set only by the user's own tap on the button that names the size of that chain's flyer; a run without it (the button "Fetch prices", an
   * automatic fetch) never touches those stores. `force` then reads that flyer anew.
   */
  large?: string;
  /** With `large`: the flyer the question named (`LargeSize.slug`). If the chain lists another one when the run starts, nothing is downloaded and the line says so. */
  flyer?: string;
  /** An automatic try (the user opened the shopping plan): only the stores that may be asked, the smaller regular budget, no summary line for the others. */
  auto?: boolean;
  /** The stop ids the plan the user sees visits, by chain id (src/visitedMarkets.ts `visitedFrom`): the markets the run asks (ADR 0012 D1, #628). Unset: the default plan's. */
  visited?: Record<string, string>;
}

/** What the small documents say before a big download: its size (and whether it is the second try of the day), or why nothing is offered. */
export type LargeSize =
  | { kind: "size"; mb: number; second: boolean; store: string; slug: string }
  | { kind: "spent"; why: "body" | "refused" | "tooLarge" | "twice" }
  | { kind: "none" | "unsized" | "unreadable" | "tooLarge" | "busy" | "current" | "error" | "migrate" };

/** What the page "Shopping plan" and the page "Stores & prices" get to fetch prices. */
export interface PricesApi {
  /** The shared request gate as the pages see it: while the store search holds it a run does nothing, so the bar waits and says why. Unset: never held. */
  readonly requests?: GateView;
  state(): FetchState;
  /** Calls back after every change of the state; returns the way to stop. */
  subscribe(listener: () => void): () => void;
  run(request?: RunRequest): Promise<void>;
  /** The device is a phone or tablet; the question before a big download adds what that costs in memory. */
  readonly mobile?: boolean;
  /** A big file is closed for today on this device by an answer (a body, a refusal, a body over the cap, or two transfers without an answer): it is read again tomorrow, not today. */
  largeClosed?(): boolean;
  /** Reads the small documents of the big download of one store (Lidl's overview and flyer JSON) and gives the size the question names, with the store and the flyer. Nothing big is requested. */
  largeSize?(store: string, visited?: Record<string, string>): Promise<LargeSize>;
  /** The stop ids the default plan visits by chain id, for a page that has no plan of its own (the Stores page): the same ones a run without `RunRequest.visited` asks. Unset: none. */
  visited?(
    shoppingText: string,
    storesText: string,
    catalogs?: Record<string, string | undefined>,
  ): Record<string, string>;
  cancel(): void;
  /** The first-run notice of this device was confirmed. */
  confirmed(): boolean;
  /** Confirms the notice on this device; `auto` is the box "fetch automatically when I open the plan" (the switch of this device). */
  confirm(auto?: boolean, reference?: boolean): void;
  /** The setting is on, the run would ask for reference prices and this device said no to the box: no notice comes again, the bar offers a way back (ADR 0012 D9). Unset: never. */
  referenceDeclined?(storesText: string, catalogs?: Record<string, string | undefined>): boolean;
  /** The setting for reference prices is on, the run would ask for them (Aldi Nord is no chain in use) and this device has not ticked its separate box: the notice asks again, only for that (ADR 0012 D9). Unset: never. */
  referenceAsk?(storesText: string, catalogs?: Record<string, string | undefined>): boolean;
  /** Remembers the box for reference prices on this device (the notice that came after the first one). */
  confirmReference?(on: boolean): void;
  /** The automatic fetch is on for this device (confirmed, and the switch is on). */
  autoOn(): boolean;
  /** The switch as this device stored it: true or false when the user chose, undefined when nothing was chosen yet. */
  autoStored(): boolean | undefined;
  /** The switch of this device; turning it on needs the confirmation. */
  setAuto(on: boolean): void;
  /** The user opened the shopping plan: an automatic try, when the rules in src/fetchAuto.ts allow one. Never throws, never starts a second run. */
  auto(): Promise<void>;
  /** The device's answers of the store searches for the place of this Stores note (candidate rule (3), src/chainCandidates.ts): a chain without a market that is a candidate by it is fetched too. Unset: none. */
  searches?(storesText: string): Record<string, SearchState>;
  /** The ids the device's latest store search did not find in the chain's list, per chain (#633): the Stores list says "not found" for such a row. Unset: none. */
  notFound?(storesText: string): Record<string, string[]>;
  /** How often the record of the store searches was written, and a call back after each write: a bar that was drawn works its model out again. Unset: never changes. */
  searchVersion?(): number;
  watchSearches?(fn: () => void): () => void;
  /** The regions the device's store searches found for the place of this Stores note (#402): a market's region while no prices note holds it. Unset: none. */
  foundRegions?(storesText: string): RegionsByChain;
  /** The chains of the stores of this Stores note that a run would ask. */
  chainsInUse(storesText: string, catalogs?: Record<string, string | undefined>): ChainInUse[];
}

export const IDLE: FetchState = { running: false, stores: [], entries: null };
