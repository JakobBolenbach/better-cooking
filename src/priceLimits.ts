// The limits, budgets, types and the address check of the guarded price fetch, split out of src/priceFetch.ts (which re-exports all of it): nothing here sends a
// request. See src/priceFetch.ts for the rules. Tests: tests/priceFetch.test.ts.

import { isPublicAddress } from "./network";
import { FetchFailure, MAX_BINARY_BYTES, type Get, type GetBinary } from "./chains/types";

/** Byte budgets per store and run (initial values of the ADR), used by the caller to configure a run. */
export const OFFER_BUDGET_BYTES = 6 * 1024 * 1024;
export const REGULAR_BUDGET_BYTES = 12 * 1024 * 1024;
export const AUTO_REGULAR_BUDGET_BYTES = 4 * 1024 * 1024;
/** The regular prices read as reference prices (ADR 0012 D9), in addition to the chain budgets: 2 MB per day automatically, 6 MB per run of the button. */
export const AUTO_REFERENCE_BUDGET_BYTES = 2 * 1024 * 1024;
export const REFERENCE_BUDGET_BYTES = 6 * 1024 * 1024;
/** The one big file of a run (Lidl's flyer PDF, 67 to 83 MB in December 2026): the size cap, and the budget that allows exactly one such file. */
export const BINARY_MAX_RESPONSE_BYTES = MAX_BINARY_BYTES;
export const BINARY_BUDGET_BYTES = BINARY_MAX_RESPONSE_BYTES;
/** The download of the flyer is "slow" after 180 s (the bar says it keeps running) and waited for until 600 s after the request started, then the run ends (ADR 0012 D13, "The late body"). */
export const BINARY_SLOW_MS = 180_000;
export const BINARY_TIMEOUT_MS = 600_000;
/** A request to the host that has not settled after this long (twice the hard cap) no longer holds the host for the next big download: a hung transport must not lock Lidl for the session. */
export const BINARY_STALE_MS = 2 * BINARY_TIMEOUT_MS;

export interface PriceFetchConfig {
  /** The hosts the chain may reach: exact names, lower case. */
  hosts: readonly string[];
  /** Byte budget of the run, checked before each request. */
  maxBytes: number;
  maxRequests?: number;
  maxProductPages?: number;
  timeoutMs?: number;
  /** Size cap per response; larger responses are discarded. */
  maxResponseBytes?: number;
  /** Least time between two requests to the same host. */
  gapMs?: number;
  /** The binary path: size cap per file and timeout. */
  binaryMaxBytes?: number;
  binaryTimeoutMs?: number;
  binarySlowMs?: number;
}

export const DEFAULT_LIMITS = {
  maxRequests: 100,
  maxProductPages: 60,
  timeoutMs: 30_000,
  maxResponseBytes: 8 * 1024 * 1024,
  gapMs: 1000,
} as const;

/** The most one request may ask for with `GetOptions.timeoutMs`, ms: a longer wish is cut to this (the shared host is held that long at the most). */
export const MAX_REQUEST_TIMEOUT_MS = 60_000;

export interface Pool {
  max: number;
  used: number;
}

export interface RunStats {
  requests: number;
  productPages: number;
  /** Bytes of the response bodies as read. */
  bytes: number;
  /** Addresses requested, in order (also those that failed). */
  urls: string[];
}

/** What a big download tells while it runs and after the run gave up waiting for it. */
export interface BinaryHooks {
  /** The transfer takes longer than 180 s and is still waited for (until 600 s after it started). */
  onSlow?: () => void;
  /** The request is handed to the transport (nothing before it: a cancel, a timeout or a refusal while the host is busy never gets here). */
  onSent?: () => void;
  /** The run stopped waiting (the cap, a cancel) and the transfer ended later: with a body (discarded, never parsed) or without. */
  onLate?: (end: "body" | "none") => void;
}

export interface PriceGet {
  /** The guarded `get` with the byte budget of the config. */
  get: Get;
  /**
   * A `get` with a budget of its own that shares everything else with this one: the one-at-a-time queue, the pause and the lock per host, the
   * limits of requests and product pages, the cancel and the end after a timeout. One `PriceGet` per chain and run, so that offers
   * (6 MB) and regular prices (12 MB or 4 MB) of the same chain are paced and counted together.
   */
  budget(maxBytes: number): Get;
  /** The guarded binary fetch with a byte budget of its own (one file); shares queue, pause per host, limits and cancel with `get`. */
  binary(maxBytes?: number, hooks?: BinaryHooks): GetBinary;
  /** Ends the run: no further request is sent and a request in flight stops being waited for (its late answer is ignored). */
  cancel(): void;
  /** Has the whole `PriceGet` ended, by a cancel or a timeout? Every further request of any of its `get`s then fails; a spent byte budget or a lost connection does not end it. */
  ended(): boolean;
  stats(): RunStats;
}

/** Checks an address against the chain's host list and the public-address rule; throws `refused`. */
export function checkAddress(address: string, hosts: readonly string[]): URL {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new FetchFailure("refused", "not an address", address);
  }
  const host = url.hostname.toLowerCase();
  const ok =
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    hosts.includes(host) &&
    isPublicAddress(address);
  if (!ok) throw new FetchFailure("refused", "address not allowed", address);
  return url;
}
