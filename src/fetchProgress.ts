// What the price fetch shows while it runs and after it (issue #238, ADR 0012 "When"): the state of a run per store, the lines of the last
// run, and the interface the pages get (`PricesApi`, implemented by src/fetchPricesService.ts). Types only, no Obsidian.

import type { RunEntry } from "./fetchStatus";

export type Step = "waiting" | "offers" | "flyer" | "reading" | "regular" | "done";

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
}

/** What the page "Shopping plan" and the page "Stores & prices" get to fetch prices. */
export interface PricesApi {
  state(): FetchState;
  /** Calls back after every change of the state; returns the way to stop. */
  subscribe(listener: () => void): () => void;
  run(request?: RunRequest): Promise<void>;
  /** The device is a phone or tablet; the question before a big download says what that costs in memory. */
  readonly mobile?: boolean;
  cancel(): void;
  /** The first-run notice of this device was confirmed. */
  confirmed(): boolean;
  confirm(): void;
  /** The chains of the stores of this Stores note that a run would ask. */
  chainsInUse(storesText: string): ChainInUse[];
}

export const IDLE: FetchState = { running: false, stores: [], entries: null };
