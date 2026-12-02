// The only module that asks the network for prices (issue #238, ADR 0012 "Sources", "Request limits"). A chain module gets the `get` of
// `createPriceGet` and nothing else; it checks every request before it is sent:
// - the address is https, on the chain's host list (exact names) and `isPublicAddress`, with no port, credentials or fragment trick;
// - requests run one at a time, with at least one second between two requests to the same host;
// - limits per run (initial values): 100 requests, 60 of them product pages, and a byte budget (6 MB offers, 12 MB regular prices) that
//   is checked before each request: when it is spent the run stops with what it has (`limit`). A response cannot be aborted, so the last one
//   may push the total over the budget by up to the size cap: the budget is a target, not a ceiling;
// - timeout 30 s and size cap 8 MB per response: a response over the cap is discarded; a timeout or a cancel ends the run, the request in
//   flight may still finish in the background (requestUrl can neither abort nor stream);
// - Obsidian's default User-Agent and no other header, no cookie sent by us, redirects as `requestUrl` follows them (not visible here);
// - a refusal (401, 403, 429, 503, a challenge page) is `blocked` and never retried with other headers, cookies or addresses.
// `get` resolves for 2xx, 404 and 410 and throws `FetchFailure` otherwise (src/chains/types.ts). The transport and the clock are injectable
// for tests. Tests: tests/priceFetch.test.ts.

import { requestUrl } from "obsidian";
import { classifyResponse } from "./fetchStatus";
import { isPublicAddress } from "./network";
import { FetchFailure, type FetchResponse, type Get, type GetOptions } from "./chains/types";

/** Byte budgets per store and run (initial values of the ADR), used by the caller to configure a run. */
export const OFFER_BUDGET_BYTES = 6 * 1024 * 1024;
export const REGULAR_BUDGET_BYTES = 12 * 1024 * 1024;
export const AUTO_REGULAR_BUDGET_BYTES = 4 * 1024 * 1024;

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

export interface RunStats {
  requests: number;
  productPages: number;
  /** Bytes of the response bodies as read. */
  bytes: number;
  /** Addresses requested, in order (also those that failed). */
  urls: string[];
}

export interface PriceGet {
  get: Get;
  /** Ends the run: no further request is sent; one in flight is ignored when it returns. */
  cancel(): void;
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
  deps: { transport?: Transport; clock?: Clock } = {},
): PriceGet {
  const transport = deps.transport ?? obsidianTransport;
  const clock = deps.clock ?? realClock;
  const limits = {
    maxBytes: config.maxBytes,
    maxRequests: config.maxRequests ?? DEFAULT_LIMITS.maxRequests,
    maxProductPages: config.maxProductPages ?? DEFAULT_LIMITS.maxProductPages,
    timeoutMs: config.timeoutMs ?? DEFAULT_LIMITS.timeoutMs,
    maxResponseBytes: config.maxResponseBytes ?? DEFAULT_LIMITS.maxResponseBytes,
    gapMs: config.gapMs ?? DEFAULT_LIMITS.gapMs,
  };
  const stats: RunStats = { requests: 0, productPages: 0, bytes: 0, urls: [] };
  const lastDone = new Map<string, number>();
  let cancelled = false;
  let queue: Promise<unknown> = Promise.resolve();

  const stop = (kind: "cancelled" | "limit", message: string, url?: string): never => {
    throw new FetchFailure(kind, message, url);
  };

  async function request(address: string, options: GetOptions): Promise<FetchResponse> {
    if (cancelled) return stop("cancelled", "cancelled", address);
    const url = checkAddress(address, config.hosts);
    if (stats.requests >= limits.maxRequests) return stop("limit", "request limit", address);
    if (options.product && stats.productPages >= limits.maxProductPages)
      return stop("limit", "product page limit", address);
    if (stats.bytes >= limits.maxBytes) return stop("limit", "byte budget spent", address);
    const wait = (lastDone.get(url.hostname) ?? -Infinity) + limits.gapMs - clock.now();
    if (wait > 0) await clock.sleep(wait);
    if (cancelled) return stop("cancelled", "cancelled", address);
    stats.requests++;
    if (options.product) stats.productPages++;
    stats.urls.push(address);
    let res: FetchResponse;
    try {
      res = await withTimeout(transport(address), limits.timeoutMs, address, clock);
    } catch (e) {
      lastDone.set(url.hostname, clock.now());
      if (e instanceof FetchFailure) throw e;
      throw new FetchFailure("offline", "request failed", address);
    }
    lastDone.set(url.hostname, clock.now());
    stats.bytes += res.bytes;
    if (cancelled) return stop("cancelled", "cancelled", address);
    if (res.bytes > limits.maxResponseBytes) throw new FetchFailure("tooLarge", "response over the size cap", address);
    const failed = classifyResponse(res);
    if (failed) throw new FetchFailure(failed, `answer ${res.status}`, address);
    return res;
  }

  const get: Get = (address, options = {}) => {
    const run = queue.then(() => request(address, options));
    queue = run.catch(() => undefined);
    return run;
  };
  return {
    get,
    cancel: () => {
      cancelled = true;
    },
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
