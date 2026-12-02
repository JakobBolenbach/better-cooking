// The only module that asks the network for prices (issue #238, ADR 0012 "Sources", "Request limits"). A chain module gets the `get` of
// `createPriceGet` and nothing else; it checks every request before it is sent:
// - the address is https, on the chain's host list (exact names) and `isPublicAddress`, with no port, credentials or fragment trick;
// - requests run one at a time, with at least one second between two requests to the same host;
// - limits per run (initial values): 100 requests, 60 of them product pages, and a byte budget (6 MB offers, 12 MB regular prices) that
//   is checked before each request: when it is spent the run stops with what it has (`limit`). A response cannot be aborted, so the last one
//   may push the total over the budget by up to the size cap: the budget is a target, not a ceiling;
// - timeout 30 s and size cap 8 MB per response: a response over the cap is discarded; a timeout or a cancel ends the run (after a timeout
//   every further `get` throws `timeout`, after a refusal every further `get` to that host throws `blocked`, so no second request runs next to the one still in flight; a cancel stops waiting at once), the
//   request in flight may still finish in the background (requestUrl can neither abort nor stream);
// - the pause and the request in flight per host can be shared between several `createPriceGet`s (`pace`, src/hostPace.ts), so the store search
//   and the price fetch never send two requests to one host side by side;
// - one `createPriceGet` per chain and run: `budget(bytes)` gives a second `get` with its own byte budget (offers 6 MB, regular prices
//   12 MB) that shares the queue, the pause per host, the request limits and the cancel;
// - Obsidian's default User-Agent and no other header, no cookie sent by us, redirects as `requestUrl` follows them: a redirect to another host is NOT checked against the allowlist and its final address is not visible here
//   (the response object has no URL);
// - a refusal (401, 403, 429, 503, a challenge page) is `blocked` and never retried with other headers, cookies or addresses.
// - one binary path (`PriceGet.binary`) for a single big file (one file per run), Lidl's flyer PDF: `arrayBuffer`, never `.text`; its own size cap (100 MB), timeout (180 s)
//   and byte budget (one file), the same host allowlist, public-address rule, queue, pause per host and cancel. The bytes are handed to the caller and
//   never written anywhere by this module (no vault, no cache, no file);
// `get` resolves for 2xx, 404 and 410 and throws `FetchFailure` otherwise (src/chains/types.ts). The transport and the clock are injectable
// for tests. Tests: tests/priceFetch.test.ts.

import { requestUrl } from "obsidian";
import { classifyResponse } from "./fetchStatus";
import { createHostPace, type HostPace } from "./hostPace";
import { binaryHead, isPdf } from "./binaryBody";
import { isPublicAddress } from "./network";
import {
  FetchFailure,
  MAX_BINARY_BYTES,
  type BinaryResponse,
  type FailKind,
  type FetchResponse,
  type Get,
  type GetBinary,
  type GetOptions,
} from "./chains/types";

/** Byte budgets per store and run (initial values of the ADR), used by the caller to configure a run. */
export const OFFER_BUDGET_BYTES = 6 * 1024 * 1024;
export const REGULAR_BUDGET_BYTES = 12 * 1024 * 1024;
export const AUTO_REGULAR_BUDGET_BYTES = 4 * 1024 * 1024;
/** The one big file of a run (Lidl's flyer PDF, 67 to 83 MB in December 2026): the size cap, and the budget that allows exactly one such file. */
export const BINARY_MAX_RESPONSE_BYTES = MAX_BINARY_BYTES;
export const BINARY_BUDGET_BYTES = BINARY_MAX_RESPONSE_BYTES;
export const BINARY_TIMEOUT_MS = 180_000;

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
}

export const DEFAULT_LIMITS = {
  maxRequests: 100,
  maxProductPages: 60,
  timeoutMs: 30_000,
  maxResponseBytes: 8 * 1024 * 1024,
  gapMs: 1000,
} as const;

/** One plain GET. No headers are passed: the transport sends Obsidian's defaults. */
export type Transport = (url: string) => Promise<FetchResponse>;

/** One plain GET for a binary body (`arrayBuffer`). */
export type BinaryTransport = (url: string) => Promise<BinaryResponse>;

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
  /** Runs `fn` after `ms`; the returned function cancels it. */
  after(ms: number, fn: () => void): () => void;
}

const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
  after: (ms, fn) => {
    const id = window.setTimeout(fn, ms);
    return () => window.clearTimeout(id);
  },
};

/** The real transport: `requestUrl` with the address only (its default User-Agent, no body, no cookies of ours), errors as statuses. */
export const obsidianTransport: Transport = async (url) => {
  const r = await requestUrl({ url, method: "GET", throw: false });
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.headers ?? {})) headers[k.toLowerCase()] = String(v);
  const bytes = r.arrayBuffer?.byteLength ?? 0;
  let text = "";
  try {
    text = r.text;
  } catch {
    /* not text: an empty body is read as a page that has nothing */
  }
  return { status: r.status, text, headers, bytes };
};

/** The real binary transport: `requestUrl`, the body as `arrayBuffer` (never read as text). */
export const obsidianBinaryTransport: BinaryTransport = async (url) => {
  const r = await requestUrl({ url, method: "GET", throw: false });
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.headers ?? {})) headers[k.toLowerCase()] = String(v);
  const data = r.arrayBuffer ?? new ArrayBuffer(0);
  return { status: r.status, headers, data, bytes: data.byteLength };
};

interface Pool {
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

export interface PriceGet {
  /** The guarded `get` with the byte budget of the config. */
  get: Get;
  /**
   * A `get` with a budget of its own that shares everything else with this one: the one-at-a-time queue, the pause per host, the
   * limits of requests and product pages, the cancel and the end after a timeout. One `PriceGet` per chain and run, so that offers
   * (6 MB) and regular prices (12 MB or 4 MB) of the same chain are paced and counted together.
   */
  budget(maxBytes: number): Get;
  /** The guarded binary fetch with a byte budget of its own (one file); shares queue, pause per host, limits and cancel with `get`. */
  binary(maxBytes?: number): GetBinary;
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

export function createPriceGet(
  config: PriceFetchConfig,
  deps: {
    transport?: Transport;
    binaryTransport?: BinaryTransport;
    clock?: Clock;
    pace?: HostPace;
    /** Called with the promise that goes into the request queue, so that a test can see that it holds no answer. */
    onQueued?: (queued: Promise<unknown>) => void;
  } = {},
): PriceGet {
  const transport = deps.transport ?? obsidianTransport;
  const binaryTransport = deps.binaryTransport ?? obsidianBinaryTransport;
  const clock = deps.clock ?? realClock;
  const limits = {
    binaryMaxBytes: config.binaryMaxBytes ?? BINARY_MAX_RESPONSE_BYTES,
    binaryTimeoutMs: config.binaryTimeoutMs ?? BINARY_TIMEOUT_MS,
    maxRequests: config.maxRequests ?? DEFAULT_LIMITS.maxRequests,
    maxProductPages: config.maxProductPages ?? DEFAULT_LIMITS.maxProductPages,
    timeoutMs: config.timeoutMs ?? DEFAULT_LIMITS.timeoutMs,
    maxResponseBytes: config.maxResponseBytes ?? DEFAULT_LIMITS.maxResponseBytes,
    gapMs: config.gapMs ?? DEFAULT_LIMITS.gapMs,
  };
  const stats: RunStats = { requests: 0, productPages: 0, bytes: 0, urls: [] };
  // The pause and the request in flight per host: shared with other `PriceGet`s when the caller passes one `pace` (src/hostPace.ts).
  const { lastDone, running } = deps.pace ?? createHostPace();
  let cancelled = false;
  let timedOut = false;
  const blockedHosts = new Set<string>();
  let queue: Promise<unknown> = Promise.resolve();
  // The big files this run has asked for (the limit is one), shared by every `binary()` of this `PriceGet`.
  let files = 0;
  let cancelNow = (): void => undefined;
  const cancelSignal = new Promise<void>((resolve) => {
    cancelNow = resolve;
  });

  const fail = (kind: FailKind, message: string, url?: string): never => {
    throw new FetchFailure(kind, message, url);
  };
  const ended = (address: string): void => {
    if (cancelled) fail("cancelled", "cancelled", address);
    if (timedOut) fail("timeout", "the run ended after a timeout", address);
  };
  /** The promise, or a `cancelled` failure as soon as the run is cancelled. */
  const unlessCancelled = <T>(p: Promise<T>, address: string): Promise<T> =>
    Promise.race([
      p,
      cancelSignal.then(() => {
        throw new FetchFailure("cancelled", "cancelled", address);
      }),
    ]);

  /** Every check that comes before a request is sent, and the waiting for the host; counts the request. Throws `FetchFailure`. */
  async function admit(pool: Pool, address: string, options: GetOptions, binary: boolean): Promise<URL> {
    ended(address);
    const url = checkAddress(address, config.hosts);
    // A host that refused once is not asked again in this run, whatever the address (ADR: a refusal is never retried).
    if (blockedHosts.has(url.hostname)) return fail("blocked", "the host refused an earlier request", address);
    if (stats.requests >= limits.maxRequests) return fail("limit", "request limit", address);
    if (options.product && stats.productPages >= limits.maxProductPages)
      return fail("limit", "product page limit", address);
    if (pool.used >= pool.max) return fail("limit", "byte budget spent", address);
    // A request of another run (or one that a cancel stopped waiting for) may still be running to this host: wait for it, at most one timeout.
    const busy = running.get(url.hostname);
    const timeoutMs = binary ? limits.binaryTimeoutMs : limits.timeoutMs;
    // A big file is never started on top of one that still runs (after a cancel or a timeout the transfer goes on): that would be two files of 70 MB at once.
    if (busy && binary) return fail("busy", "an earlier download to this host is still running", address);
    if (busy) await unlessCancelled(settledOrTimeout(busy, timeoutMs, clock), address);
    ended(address);
    const wait = (lastDone.get(url.hostname) ?? -Infinity) + limits.gapMs - clock.now();
    if (wait > 0) await unlessCancelled(clock.sleep(wait), address);
    ended(address);
    stats.requests++;
    if (options.product) stats.productPages++;
    stats.urls.push(address);
    return url;
  }

  /** The transport call with its timeout and the bookkeeping of the host's request in flight. */
  async function exchange(url: URL, address: string, binary: boolean): Promise<FetchResponse & { data?: ArrayBuffer }> {
    const timeoutMs = binary ? limits.binaryTimeoutMs : limits.timeoutMs;
    try {
      // The binary body is never turned into text by us: only a small body that is no PDF is decoded, so that a challenge page is seen (`binaryHead`).
      const call: Promise<FetchResponse & { data?: ArrayBuffer }> = binary
        ? binaryTransport(address).then((b) => ({
            status: b.status,
            headers: b.headers,
            bytes: b.bytes,
            text: binaryHead(b),
            data: b.data,
          }))
        : transport(address);
      const settled: Promise<void> = call
        .then(
          () => undefined,
          () => undefined,
        )
        .then(() => {
          lastDone.set(url.hostname, clock.now());
          if (running.get(url.hostname) === settled) running.delete(url.hostname);
        });
      running.set(url.hostname, settled);
      return await unlessCancelled(withTimeout(call, timeoutMs, address, clock), address);
    } catch (e) {
      lastDone.set(url.hostname, clock.now());
      // A request that is still running in the background must not be joined by another one to the same host.
      if (e instanceof FetchFailure) {
        if (e.kind === "timeout") timedOut = true;
        throw e;
      }
      throw new FetchFailure("offline", "request failed", address);
    }
  }

  /** What the answer means: counts its bytes, applies the size cap, and turns a refusal, a challenge or a body that is no PDF into a failure. */
  function settle(
    pool: Pool,
    url: URL,
    address: string,
    res: FetchResponse & { data?: ArrayBuffer },
    binary: boolean,
  ): FetchResponse & { data?: ArrayBuffer } {
    lastDone.set(url.hostname, clock.now());
    stats.bytes += res.bytes;
    pool.used += res.bytes;
    ended(address);
    if (res.bytes > (binary ? limits.binaryMaxBytes : limits.maxResponseBytes))
      throw new FetchFailure("tooLarge", "response over the size cap", address);
    const failed = classifyResponse(res);
    if (failed) {
      if (failed === "blocked") blockedHosts.add(url.hostname);
      throw new FetchFailure(failed, `answer ${res.status}`, address);
    }
    // A 2xx answer for the file that is no PDF (an error page, a page of another kind) is not handed to pdf.js.
    if (binary && res.status >= 200 && res.status < 300 && !isPdf(res.data, res.headers))
      throw new FetchFailure("offline", "the answer is not a PDF", address);
    return res;
  }

  async function request(
    pool: Pool,
    address: string,
    options: GetOptions,
    binary = false,
  ): Promise<FetchResponse & { data?: ArrayBuffer }> {
    const url = await admit(pool, address, options, binary);
    return settle(pool, url, address, await exchange(url, address, binary), binary);
  }

  const getWith = (maxBytes: number): Get => {
    const pool = { max: maxBytes, used: 0 };
    return (address, options = {}) => {
      const run = queue.then(() => request(pool, address, options));
      // Only the end of the request is kept for the next one, never its value (a body would stay reachable until the next request).
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      deps.onQueued?.(queue);
      return run;
    };
  };
  const binaryWith = (maxBytes: number): GetBinary => {
    const pool = { max: maxBytes, used: 0 };
    return (address) => {
      // One big file per run, however many `binary()` the stores of the chain got: counted here, before the request is queued, so that two
      // calls at once cannot both pass (the size cap alone would allow two files).
      try {
        checkAddress(address, config.hosts);
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new FetchFailure("refused", "address not allowed", address));
      }
      if (files >= 1) return Promise.reject(new FetchFailure("another", "one big file per run", address));
      files++;
      const run = queue.then(() => request(pool, address, {}, true));
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      deps.onQueued?.(queue);
      return run.then((res) => ({
        status: res.status,
        headers: res.headers,
        bytes: res.bytes,
        data: res.data ?? new ArrayBuffer(0),
      }));
    };
  };
  return {
    get: getWith(config.maxBytes),
    binary: (maxBytes = BINARY_BUDGET_BYTES) => binaryWith(maxBytes),
    budget: getWith,
    cancel: () => {
      cancelled = true;
      cancelNow();
    },
    ended: () => cancelled || timedOut,
    stats: () => ({ ...stats, urls: [...stats.urls] }),
  };
}

/** The promise, or a `timeout` failure after `ms` (the request itself goes on; its late result is ignored). */
async function withTimeout<T>(p: Promise<T>, ms: number, url: string, clock: Clock): Promise<T> {
  let cancel = (): void => undefined;
  const late = new Promise<never>((_, reject) => {
    cancel = clock.after(ms, () => reject(new FetchFailure("timeout", "no answer in time", url)));
  });
  try {
    return await Promise.race([p, late]);
  } finally {
    cancel();
  }
}

/** Resolves when `p` has settled or after `ms`, whichever comes first. */
async function settledOrTimeout(p: Promise<void>, ms: number, clock: Clock): Promise<void> {
  let cancel = (): void => undefined;
  const late = new Promise<void>((resolve) => {
    cancel = clock.after(ms, resolve);
  });
  try {
    await Promise.race([p, late]);
  } finally {
    cancel();
  }
}
