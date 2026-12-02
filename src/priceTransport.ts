// The transports and the clock of the price requests (issue #238, ADR 0012 "Request limits"), split out of src/priceFetch.ts: the real GETs through
// Obsidian's `requestUrl` (text, and the bytes of one big file), the injectable clock, and the two waits with a limit. Nothing here checks an address:
// src/priceFetch.ts does that before any of this is called. Tested through tests/priceFetch.test.ts and tests/priceFetchBinary.test.ts.

import { requestUrl } from "obsidian";
import { FetchFailure, type BinaryResponse, type FetchResponse } from "./chains/types";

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

export const realClock: Clock = {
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

/** The promise, or a `timeout` failure after `ms` (the request itself goes on; its late result is ignored). */
export async function withTimeout<T>(p: Promise<T>, ms: number, url: string, clock: Clock): Promise<T> {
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
export async function settledOrTimeout(p: Promise<void>, ms: number, clock: Clock): Promise<void> {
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
