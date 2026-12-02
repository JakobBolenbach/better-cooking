// Loads the map tiles of OpenStreetMap for the stores map (issue #320, ADR 0012 "Stores on a map"). It follows the tile usage policy
// of the OpenStreetMap Foundation (https://operations.osmfoundation.org/policies/tiles/):
// - only `tile.openstreetmap.org`, https, the path of a tile, `isPublicAddress`: an own allowlist, apart from the price hosts of src/priceFetch.ts;
// - a clear and stable User-Agent that names the plugin and its version, and nothing else that identifies the user;
// - only tiles of the view that is open: no prefetching of the surroundings, no offline copies, nothing written to disk; a request for a tile
//   that is no longer in view is dropped before it is sent;
// - at most 3 requests at once, each with a timeout (a hung request does not keep a slot for good);
// - the answers are kept in memory (a `TileStore`, at most 150 tiles, shared by all maps of a session) as long as `Cache-Control: max-age` or
//   `Expires` allows; an expired tile is asked for again with `If-None-Match` / `If-Modified-Since` and a 304 renews it;
// - an answer that says "Access blocked" (an `x-blocked` header, or 403 or 429) is never shown; the store remembers it for an hour and the
//   loader says "blocked" and stops asking, also after the map is closed and opened again.
// The picture bytes become a blob address (`URL.createObjectURL`) per loader (per open map) that is revoked when the tile leaves the view's
// cache and when the loader ends; the bytes themselves stay in the store.
// The transport is injected (the real one is src/tileTransport.ts), so tests and the preview need no network and import no Obsidian. Tests: tests/tileLoader.test.ts.

import type { TileKey } from "./geo";
import { isPublicAddress } from "./network";

export const TILE_HOST = "tile.openstreetmap.org";
export const MAX_CACHED_TILES = 150;
export const MAX_PARALLEL = 3;
/** How long a tile without `max-age` and `Expires` is kept, in seconds (the tile usage policy asks for at least 7 days). */
export const DEFAULT_MAX_AGE_S = 7 * 24 * 3600;
/** A tile that was loaded is not asked for again within this time, even if it says `no-cache` (a pan must not ask for the same tiles again). */
export const MIN_RECHECK_MS = 5 * 60_000;
/** A request that has no answer after this time counts as failed (as in src/priceFetch.ts); its slot is free again. */
export const REQUEST_TIMEOUT_MS = 30_000;
/** After an "Access blocked" answer the maps do not ask for this long. */
export const BLOCK_PAUSE_MS = 60 * 60_000;
/** A failed tile is not asked for again within this time, in milliseconds. */
export const RETRY_AFTER_MS = 30_000;
export const PROJECT_URL = "https://github.com/JakobBolenbach/better-cooking";

export interface TileResponse {
  status: number;
  /** Header names in lower case. */
  headers: Record<string, string>;
  body: ArrayBuffer;
}

/** One tile kept in memory: the picture bytes, when they expire and what is needed to ask whether they are still good. */
export interface StoredTile {
  blob: Blob;
  expires: number;
  loadedAt: number;
  etag?: string;
  lastModified?: string;
}

/** The session cache of tile bytes and the block status: at most `maxTiles` tiles, the least recently used go first. Holds no blob addresses. */
export interface TileStore {
  tiles: Map<string, StoredTile>;
  blockedUntil: number;
  maxTiles: number;
}

export function createTileStore(maxTiles = MAX_CACHED_TILES): TileStore {
  return { tiles: new Map(), blockedUntil: 0, maxTiles };
}

/** The store of the plugin session: it outlives a single map, so closing and opening the map does not load every tile again. */
export const sessionTileStore: TileStore = createTileStore();

/** One plain GET with the given headers; resolves for any status, rejects when there is no connection. */
export type TileFetch = (url: string, headers: Record<string, string>) => Promise<TileResponse>;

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

/** How long an answer may be reused in milliseconds: `max-age`, else `Expires` (an unreadable one counts as already expired), else 7 days. */
export function freshnessMs(headers: Record<string, string>, now: number): number {
  const age = maxAgeSeconds(headers["cache-control"]);
  if (age !== null) return age * 1000;
  const expires = headers["expires"];
  if (expires !== undefined) {
    const t = Date.parse(expires);
    return Number.isFinite(t) ? Math.max(0, t - now) : 0;
  }
  return DEFAULT_MAX_AGE_S * 1000;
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
  /** Tiles of the current view that failed (no connection, error status, timeout); tried again after 30 seconds, by itself up to 3 times in a row. */
  failed(): number;
  /** Ends the loader: revokes every blob address, drops the queue, ignores late answers. */
  dispose(): void;
}

export interface TileLoaderOptions {
  /** Plugin version for the User-Agent (`manifest.version`). */
  version: string;
  /** The transport: `obsidianTileFetch` (src/tileTransport.ts) in the plugin, a stand-in in tests and the preview. */
  fetch: TileFetch;
  /** The cache of tile bytes; `sessionTileStore` in the plugin. Without it the loader has a store of its own (tests). */
  store?: TileStore;
  now?: () => number;
  createUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
  parallel?: number;
  timeoutMs?: number;
}

/** Automatic new tries of failed tiles in a row (reset by any tile that arrives). */
const AUTO_RETRIES = 3;

export function createTileLoader(o: TileLoaderOptions): TileLoader {
  const doFetch = o.fetch;
  const store = o.store ?? createTileStore();
  const now = o.now ?? (() => Date.now());
  const createUrl = o.createUrl ?? ((b: Blob) => URL.createObjectURL(b));
  const revokeUrl = o.revokeUrl ?? ((u: string) => URL.revokeObjectURL(u));
  const parallel = o.parallel ?? MAX_PARALLEL;
  const timeoutMs = o.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const userAgentHeader = userAgent(o.version);
  const urls = new Map<string, string>(); // blob addresses of this map, in the order of last use
  const failedAt = new Map<string, number>();
  const queue: TileKey[] = [];
  const inflight = new Set<string>();
  const listeners = new Set<() => void>();
  let visible = new Set<string>();
  let lastKeys: readonly TileKey[] = [];
  let ended = false;
  let active = 0;
  let autoRetries = 0;
  let retryTimer: number | null = null;

  const isBlocked = () => store.blockedUntil > now();
  const notify = () => listeners.forEach((f) => f());
  const fresh = (id: string) => {
    const e = store.tiles.get(id);
    return !!e && (e.expires > now() || e.loadedAt + MIN_RECHECK_MS > now());
  };
  const dropUrl = (id: string) => {
    const u = urls.get(id);
    if (u !== undefined) revokeUrl(u);
    urls.delete(id);
  };
  const evict = () => {
    for (const id of [...store.tiles.keys()]) {
      if (store.tiles.size <= store.maxTiles) break;
      if (!visible.has(id)) store.tiles.delete(id);
    }
    for (const id of [...urls.keys()]) if (!store.tiles.has(id) && !visible.has(id)) dropUrl(id); // its bytes are gone
  };
  /** A request that settles with the answer, or rejects after the timeout; the slot of a hung request is free again at that moment. */
  const withTimeout = (p: Promise<TileResponse>): Promise<TileResponse> =>
    new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("timeout")), timeoutMs);
      p.then(
        (r) => {
          window.clearTimeout(timer);
          resolve(r);
        },
        (e: unknown) => {
          window.clearTimeout(timer);
          reject(e instanceof Error ? e : new Error("request failed"));
        },
      );
    });

  function scheduleRetry(): void {
    if (retryTimer !== null || ended || autoRetries >= AUTO_RETRIES) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      autoRetries++;
      if (!ended && !isBlocked()) api.show(lastKeys);
    }, RETRY_AFTER_MS);
  }

  async function load(k: TileKey): Promise<void> {
    const id = keyOf(k);
    const address = tileUrl(k);
    if (!address) return;
    const old = store.tiles.get(id);
    const headers: Record<string, string> = { "User-Agent": userAgentHeader };
    if (old?.etag) headers["If-None-Match"] = old.etag;
    else if (old?.lastModified) headers["If-Modified-Since"] = old.lastModified;
    try {
      const r = await withTimeout(doFetch(address, headers));
      if (ended) return;
      const t = now();
      if (isBlockedAnswer(r)) {
        store.blockedUntil = t + BLOCK_PAUSE_MS;
        queue.length = 0;
      } else if (r.status === 304 && old) {
        store.tiles.delete(id); // renewed: last in line for eviction
        store.tiles.set(id, { ...old, expires: t + freshnessMs(r.headers, t), loadedAt: t });
        failedAt.delete(id);
      } else if (
        r.status === 200 &&
        (r.headers["content-type"] ?? "image/png").startsWith("image/") &&
        r.body.byteLength > 0
      ) {
        store.tiles.delete(id);
        store.tiles.set(id, {
          blob: new Blob([r.body], { type: r.headers["content-type"] ?? "image/png" }),
          expires: t + freshnessMs(r.headers, t),
          loadedAt: t,
          etag: r.headers["etag"],
          lastModified: r.headers["last-modified"],
        });
        dropUrl(id); // the next `url` makes the address of the new picture
        failedAt.delete(id);
        autoRetries = 0;
        evict();
      } else {
        failedAt.set(id, t);
        scheduleRetry();
      }
    } catch {
      if (!ended) {
        failedAt.set(id, now());
        scheduleRetry();
      }
    }
  }

  function pump(): void {
    while (!ended && !isBlocked() && active < parallel && queue.length > 0) {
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

  const api: TileLoader = {
    show(keys) {
      if (ended) return;
      lastKeys = keys;
      visible = new Set(keys.map(keyOf));
      for (let i = queue.length - 1; i >= 0; i--) if (!visible.has(keyOf(queue[i]))) queue.splice(i, 1);
      for (const k of keys) {
        const id = keyOf(k);
        const e = store.tiles.get(id);
        if (e) {
          store.tiles.delete(id); // used now: last in line for eviction
          store.tiles.set(id, e);
        }
        const retryAt = (failedAt.get(id) ?? -Infinity) + RETRY_AFTER_MS;
        if (fresh(id) || inflight.has(id) || queue.some((q) => keyOf(q) === id) || retryAt > now()) continue;
        queue.push(k);
      }
      pump();
    },
    url(k) {
      const id = keyOf(k);
      const known = urls.get(id);
      if (known !== undefined) return known;
      const e = store.tiles.get(id);
      if (!e) return undefined;
      const u = createUrl(e.blob);
      urls.set(id, u);
      return u;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    state: () => (isBlocked() ? "blocked" : "ok"),
    failed: () => [...visible].filter((id) => failedAt.has(id) && !store.tiles.has(id)).length,
    dispose() {
      ended = true;
      queue.length = 0;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      retryTimer = null;
      for (const u of urls.values()) revokeUrl(u);
      urls.clear();
      listeners.clear();
    },
  };
  return api;
}
