// What the price fetch shows while it runs and after it (issue #238, ADR 0012 "When"): the state of a run per store, the lines of the last
// run, and the interface the pages get (`PricesApi`, implemented by src/fetchPricesService.ts). Types only, no Obsidian.

import type { RunEntry } from "./fetchStatus";

export type Step = "waiting" | "offers" | "flyer" | "late" | "reading" | "regular" | "done";

export interface StoreProgress {
  id: string;
  name: string;
  step: Step;
  /** When the step began (ms since the epoch): the bar shows how long a download takes. */
  since?: number;
}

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
}

export interface RunRequest {
  /** "Fetch again": ignore freshness and remembered misses. */
  force?: boolean;
  /**
   * Fetch the stores of the chains with one big download (Lidl's flyer, `ChainSource.large`) and only those. Set only by the user's own tap on the
   * button that names the size; a run without it (the button "Fetch prices", an automatic fetch) never touches those stores.
   */
  large?: boolean;
  /** An automatic try (the user opened the shopping plan): only the stores that may be asked, the smaller regular budget, no summary line for the others. */
  auto?: boolean;
}

/** What the small documents say before a big download: its size (and whether it is the second try of the day), or why nothing is offered. */
export type LargeSize =
  | { kind: "size"; mb: number; second: boolean }
  | { kind: "spent"; why: "body" | "refused" | "tooLarge" | "twice" }
  | { kind: "none" | "unsized" | "unreadable" | "tooLarge" | "busy" | "desktopOnly" | "error" };

/** What the page "Shopping plan" and the page "Stores & prices" get to fetch prices. */
export interface PricesApi {
  state(): FetchState;
  /** Calls back after every change of the state; returns the way to stop. */
  subscribe(listener: () => void): () => void;
  run(request?: RunRequest): Promise<void>;
  /** The device is a phone or tablet; the question before a big download says what that costs in memory. */
  readonly mobile?: boolean;
  /** A transfer of a big file ended today without the file: the next download is the second of the day, and the question says so ("up to 2 downloads"). */
  largeRepeat?(): boolean;
  /** Reads the small documents of the big download (Lidl's overview and flyer JSON) and gives the size the question names. Nothing big is requested; on a phone or tablet nothing at all (`desktopOnly`). */
  largeSize?(): Promise<LargeSize>;
  cancel(): void;
  /** The first-run notice of this device was confirmed. */
  confirmed(): boolean;
  /** Confirms the notice on this device; `auto` is the box "fetch automatically when I open the plan" (the switch of this device). */
  confirm(auto?: boolean): void;
  /** The automatic fetch is on for this device (confirmed, and the switch is on). */
  autoOn(): boolean;
  /** The switch as this device stored it: true or false when the user chose, undefined when nothing was chosen yet. */
  autoStored(): boolean | undefined;
  /** The switch of this device; turning it on needs the confirmation. */
  setAuto(on: boolean): void;
  /** The user opened the shopping plan: an automatic try, when the rules in src/fetchAuto.ts allow one. Never throws, never starts a second run. */
  auto(): Promise<void>;
  /** The chains of the stores of this Stores note that a run would ask. */
  chainsInUse(storesText: string): ChainInUse[];
}

export const IDLE: FetchState = { running: false, stores: [], entries: null };
