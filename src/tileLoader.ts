// Loads the map tiles of OpenStreetMap for the stores map (issue #320, ADR 0012 "Stores on a map"). It follows the tile usage policy
// of the OpenStreetMap Foundation (https://operations.osmfoundation.org/policies/tiles/):
// - only `tile.openstreetmap.org`, https, the path of a tile, `isPublicAddress`: an own allowlist, apart from the price hosts of src/priceFetch.ts;
// - a clear and stable User-Agent that names the plugin and its version, and nothing else that identifies the user;
// - only tiles of the view that is open: no prefetching of the surroundings, no offline copies, nothing written to disk; a request for a tile
//   that is no longer in view is dropped before it is sent;
// - at most 3 requests at once; the answers are kept in memory (at most 150 tiles) as long as `Cache-Control: max-age` allows;
// - an answer that says "Access blocked" (an `x-blocked` header, or 403 or 429) is never shown; the loader says "blocked" and stops asking.
// The picture bytes become a blob address (`URL.createObjectURL`) that is revoked when the tile leaves the cache and when the loader ends.
// The transport is injectable, so tests and the preview need no network. Tests: tests/tileLoader.test.ts.

import { requestUrl } from "obsidian";
import type { TileKey } from "./geo";
import { isPublicAddress } from "./network";

export const TILE_HOST = "tile.openstreetmap.org";
export const MAX_CACHED_TILES = 150;
export const MAX_PARALLEL = 3;
/** How long a tile without `max-age` is kept, in seconds. */
export const DEFAULT_MAX_AGE_S = 3600;
/** A failed tile is not asked for again within this time, in milliseconds. */
export const RETRY_AFTER_MS = 30_000;
export const PROJECT_URL = "https://github.com/JakobBolenbach/better-cooking";

export interface TileResponse {
  status: number;
  /** Header names in lower case. */
  headers: Record<string, string>;
  body: ArrayBuffer;
}

/** One plain GET with the given headers; resolves for any status, rejects when there is no connection. */
export type TileFetch = (url: string, headers: Record<string, string>) => Promise<TileResponse>;

/** The real transport: `requestUrl` with the headers given, errors as statuses. */
export const obsidianTileFetch: TileFetch = async (url, headers) => {
  const r = await requestUrl({ url, method: "GET", headers, throw: false });
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.headers ?? {})) out[k.toLowerCase()] = String(v);
  return { status: r.status, headers: out, body: r.arrayBuffer };
};

/** The User-Agent of the plugin: stable, honest, with a way to reach the project. */
export function userAgent(version: string): string {
  const v = /^[0-9A-Za-z.+-]{1,32}$/.test(version) ? version : "0";
  return `BetterCooking/${v} (Obsidian plugin; +${PROJECT_URL})`;
}

/** The address of a tile, or null if the numbers are no tile (not whole, out of range) or the address fails the allowlist. */
export function tileUrl(k: TileKey): string | null {
  const ok = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n < max;
  if (!ok(k.z, 20) || !ok(k.x, 2 ** k.z) || !ok(k.y, 2 ** k.z)) return null;
  const address = `https://${TILE_HOST}/${k.z}/${k.x}/${k.y}.png`;
  return isAllowedTileAddress(address) ? address : null;
}

/** The allowlist: https, exactly the tile host, no port or credentials, the path of a tile, a public address. */
export function isAllowedTileAddress(address: string): boolean {
  let u: URL;
  try {
    u = new URL(address);
  } catch {
    return false;
  }
  return (
    u.protocol === "https:" &&
    u.hostname === TILE_HOST &&
    u.port === "" &&
    !u.username &&
    !u.password &&
    !u.search &&
    !u.hash &&
    /^\/\d{1,2}\/\d{1,7}\/\d{1,7}\.png$/.test(u.pathname) &&
    isPublicAddress(address)
  );
}

const keyOf = (k: TileKey) => `${k.z}/${k.x}/${k.y}`;

/** `max-age` of a Cache-Control header in seconds; `no-store` and `no-cache` count as 0; null if there is none. */
export function maxAgeSeconds(cacheControl: string | undefined): number | null {
  if (!cacheControl) return null;
  if (/\b(no-store|no-cache)\b/i.test(cacheControl)) return 0;
  const m = /\bmax-age\s*=\s*(\d{1,9})\b/i.exec(cacheControl);
  return m ? Number(m[1]) : null;
}

/** Does this answer carry the "Access blocked" picture of the tile server (or a refusal)? */
export function isBlockedAnswer(r: Pick<TileResponse, "status" | "headers">): boolean {
  return "x-blocked" in r.headers || r.status === 403 || r.status === 429;
}

export type LoaderState = "ok" | "blocked";

export interface TileLoader {
  /** Sets the tiles of the view that is open: missing ones are asked for (the first in the list first), queued ones that are not in it are dropped. */
  show(keys: readonly TileKey[]): void;
  /** The blob address of a tile that is loaded (an expired one is shown until its new picture arrives), else undefined. */
  url(k: TileKey): string | undefined;
  /** Called after a tile arrived or the state changed; returns the function that removes the listener. */
  subscribe(fn: () => void): () => void;
  state(): LoaderState;
  /** Tiles of the current view that failed (no connection, error status); they are tried again after 30 seconds on the next `show`. */
  failed(): number;
  /** Ends the loader: revokes every blob address, drops the queue, ignores late answers. */
  dispose(): void;
}

export interface TileLoaderOptions {
  /** Plugin version for the User-Agent (`manifest.version`). */
  version: string;
  fetch?: TileFetch;
  now?: () => number;
  createUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
  maxTiles?: number;
  parallel?: number;
}

interface Entry {
  url: string;
  expires: number;
}

export function createTileLoader(o: TileLoaderOptions): TileLoader {
  const doFetch = o.fetch ?? obsidianTileFetch;
  const now = o.now ?? (() => Date.now());
  const createUrl = o.createUrl ?? ((b: Blob) => URL.createObjectURL(b));
  const revokeUrl = o.revokeUrl ?? ((u: string) => URL.revokeObjectURL(u));
  const maxTiles = o.maxTiles ?? MAX_CACHED_TILES;
  const parallel = o.parallel ?? MAX_PARALLEL;
  const headers = { "User-Agent": userAgent(o.version) };
  const cache = new Map<string, Entry>(); // in the order of last use
  const failedAt = new Map<string, number>();
  const queue: TileKey[] = [];
  const inflight = new Set<string>();
  const listeners = new Set<() => void>();
  let visible = new Set<string>();
  let blocked = false;
  let ended = false;
  let active = 0;

  const notify = () => listeners.forEach((f) => f());
  const fresh = (k: string) => {
    const e = cache.get(k);
    return !!e && e.expires > now();
  };
  const evict = () => {
    for (const [k, e] of cache) {
      if (cache.size <= maxTiles) break;
      if (visible.has(k)) continue;
      revokeUrl(e.url);
      cache.delete(k);
    }
  };

  async function load(k: TileKey): Promise<void> {
    const id = keyOf(k);
    const address = tileUrl(k);
    if (!address) return;
    try {
      const r = await doFetch(address, headers);
      if (ended) return;
      if (isBlockedAnswer(r)) {
        blocked = true;
        queue.length = 0;
      } else if (
        r.status === 200 &&
        (r.headers["content-type"] ?? "image/png").startsWith("image/") &&
        r.body.byteLength > 0
      ) {
        const maxAge = maxAgeSeconds(r.headers["cache-control"]) ?? DEFAULT_MAX_AGE_S;
        const old = cache.get(id);
        cache.delete(id);
        cache.set(id, {
          url: createUrl(new Blob([r.body], { type: r.headers["content-type"] ?? "image/png" })),
          expires: now() + maxAge * 1000,
        });
        if (old) revokeUrl(old.url);
        failedAt.delete(id);
        evict();
      } else failedAt.set(id, now());
    } catch {
      if (!ended) failedAt.set(id, now());
    }
  }

  function pump(): void {
    while (!ended && !blocked && active < parallel && queue.length > 0) {
      const k = queue.shift()!;
      const id = keyOf(k);
      if (!visible.has(id)) continue; // left the view while it waited: not sent
      inflight.add(id);
      active++;
      void load(k).finally(() => {
        inflight.delete(id);
        active--;
        notify();
        pump();
      });
    }
  }

  return {
    show(keys) {
      if (ended) return;
      visible = new Set(keys.map(keyOf));
      for (let i = queue.length - 1; i >= 0; i--) if (!visible.has(keyOf(queue[i]))) queue.splice(i, 1);
      for (const k of keys) {
        const id = keyOf(k);
        const e = cache.get(id);
        if (e) {
          cache.delete(id); // used now: last in line for eviction
          cache.set(id, e);
        }
        const retryAt = (failedAt.get(id) ?? -Infinity) + RETRY_AFTER_MS;
        if (fresh(id) || inflight.has(id) || queue.some((q) => keyOf(q) === id) || retryAt > now()) continue;
        queue.push(k);
      }
      pump();
    },
    url: (k) => cache.get(keyOf(k))?.url,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    state: () => (blocked ? "blocked" : "ok"),
    failed: () => [...visible].filter((id) => failedAt.has(id) && !cache.has(id)).length,
    dispose() {
      ended = true;
      queue.length = 0;
      for (const e of cache.values()) revokeUrl(e.url);
      cache.clear();
      listeners.clear();
    },
  };
}
