// Loads the map tiles of OpenStreetMap for the stores map (issue #320, ADR 0012 "Stores on a map"). It follows the tile usage policy
// of the OpenStreetMap Foundation (https://operations.osmfoundation.org/policies/tiles/):
// - only `tile.openstreetmap.org`, https, the path of a tile, `isPublicAddress`: an own allowlist, apart from the price hosts of src/priceFetch.ts;
// - a clear and stable User-Agent that names the plugin and its version, and nothing else that identifies the user;
// - only tiles of the view that is open: no prefetching of the surroundings, no offline copies, nothing written to disk; a request for a tile
//   that is no longer in view is dropped before it is sent;
// - at most 3 requests at once, each with a timeout; a request that hung past the timeout counts as failed for its tile and frees its slot,
//   but is still counted as open until it really ends (in the session store, so also for the next map): at most 4 real connections are open, and its
//   tile is not asked for again meanwhile; an answer that comes late (after the timeout or after dispose) is kept in the store, without a blob address;
// - only an `image/png` answer is accepted (parameters like `; charset` are ignored), checked against the PNG signature, and the blob is always
//   made as `image/png`, whatever the server says;
// - the answers are kept in memory (a `TileStore`, at most 150 tiles, shared by all maps of a session) as long as `Cache-Control: max-age` or
//   `Expires` allows; an expired tile is asked for again with `If-None-Match` / `If-Modified-Since` and a 304 renews it;
// - an answer that says "Access blocked" (an `x-blocked` header, or 403 or 429) is never shown; the store remembers it for an hour and the
//   loader says "blocked" and stops asking, also after the map is closed and opened again.
// The picture bytes become a blob address (`URL.createObjectURL`) per loader (per open map) that is revoked when the tile leaves the view's
// cache and when the loader ends; the bytes themselves stay in the store.
// The transport is injected (the real one is src/tileTransport.ts), so tests and the preview need no network and import no Obsidian. Tests: tests/tileLoader.test.ts.

import type { TileKey } from "./geo";
import { isPublicAddress } from "./network";
import {
  applyAnswer,
  BLOCK_PAUSE_MS,
  createTileStore,
  DEFAULT_MAX_AGE_S,
  freshnessMs,
  isBlockedAnswer,
  isPngAnswer,
  MAX_CACHED_TILES,
  maxAgeSeconds,
  sessionTileStore,
  RequestTimeout,
  startRequest,
  type AnswerOutcome,
  type StoredTile,
  type TileResponse,
  type TileStore,
} from "./tileStore";

export {
  applyAnswer,
  BLOCK_PAUSE_MS,
  createTileStore,
  DEFAULT_MAX_AGE_S,
  freshnessMs,
  isBlockedAnswer,
  isPngAnswer,
  MAX_CACHED_TILES,
  maxAgeSeconds,
  sessionTileStore,
  type AnswerOutcome,
  type StoredTile,
  type TileResponse,
  type TileStore,
};

export const TILE_HOST = "tile.openstreetmap.org";
export const MAX_PARALLEL = 3;
/** Real requests that may be open at once, hung ones included (a request cannot be cancelled once it is sent). */
export const MAX_OPEN_REQUESTS = 4;
/** A tile that was loaded is not asked for again within this time, even if it says `no-cache` (a pan must not ask for the same tiles again). */
export const MIN_RECHECK_MS = 5 * 60_000;
/** A request that has no answer after this time counts as failed (as in src/priceFetch.ts); its slot is free again, its connection still counts. */
export const REQUEST_TIMEOUT_MS = 30_000;
/** A failed tile is not asked for again within this time, in milliseconds. */
export const RETRY_AFTER_MS = 30_000;
export const PROJECT_URL = "https://github.com/JakobBolenbach/better-cooking";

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
  /** Ends the loader: revokes every blob address, drops the queue; a late answer still goes into the store (no blob address, no notice). */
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
  /** Real requests open at once, hung ones included. */
  maxOpen?: number;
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
  const maxOpen = o.maxOpen ?? MAX_OPEN_REQUESTS;
  const timeoutMs = o.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const userAgentHeader = userAgent(o.version);
  const urls = new Map<string, string>(); // blob addresses of this map, in the order of last use
  const failedAt = new Map<string, number>();
  const queue: TileKey[] = [];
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
  function scheduleRetry(): void {
    if (retryTimer !== null || ended || autoRetries >= AUTO_RETRIES) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      autoRetries++;
      if (!ended && !isBlocked()) place(lastKeys, true);
    }, RETRY_AFTER_MS);
  }

  /** Puts an answer into the store and updates this loader. A loader that ended only writes the store: no blob address, no listener, no timer. */
  function settle(id: string, r: TileResponse, old: StoredTile | undefined): void {
    const outcome = applyAnswer(store, id, r, old, now());
    if (outcome === "blocked") queue.length = 0;
    else if (outcome === "failed") {
      if (!ended) {
        failedAt.set(id, now());
        scheduleRetry();
      }
    } else failedAt.delete(id);
    if (outcome === "stored" && !ended) {
      dropUrl(id); // the next `url` makes the address of the new picture
      autoRetries = 0;
      evict();
    }
  }

  /** Sends one request and waits for its answer or the timeout; the answer is dealt with once, here or (if it came too late) when the request ends. */
  async function load(k: TileKey): Promise<void> {
    const id = keyOf(k);
    const address = tileUrl(k);
    if (!address) return;
    const old = store.tiles.get(id);
    const headers: Record<string, string> = { "User-Agent": userAgentHeader };
    if (old?.etag) headers["If-None-Match"] = old.etag;
    else if (old?.lastModified) headers["If-Modified-Since"] = old.lastModified;
    const req = startRequest(() => doFetch(address, headers), timeoutMs);
    store.open.add(id);
    const handled = (async (): Promise<boolean> => {
      try {
        settle(id, await req.answer, old);
        return false;
      } catch (e) {
        if (!ended) {
          failedAt.set(id, now());
          scheduleRetry();
        }
        return e instanceof RequestTimeout;
      }
    })();
    void Promise.all([req.done, handled]).then(([late, timedOut]) => {
      store.open.delete(id);
      if (timedOut && late) settle(id, late, old); // too late for the slot, but the bytes are good: no second request for them
      store.listeners.forEach((f) => f()); // the connection is really gone: a place for the next tile, in any open map
    });
    await handled;
  }

  function pump(): void {
    while (!ended && !isBlocked() && active < parallel && store.open.size < maxOpen && queue.length > 0) {
      const k = queue.shift()!;
      const id = keyOf(k);
      if (!visible.has(id) || store.open.has(id)) continue; // left the view while it waited, or its old request still runs: not sent
      active++;
      void load(k).finally(() => {
        active--;
        notify();
        pump();
      });
    }
  }

  /** Sets the view. A failed tile is asked for again only when `retryFailed` is set (a pan or zoom of the user, the counted timer): never by a store change. */
  function place(keys: readonly TileKey[], retryFailed: boolean): void {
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
      const retryAt = failedAt.has(id) && !retryFailed ? Infinity : (failedAt.get(id) ?? -Infinity) + RETRY_AFTER_MS;
      if (fresh(id) || store.open.has(id) || queue.some((q) => keyOf(q) === id) || retryAt > now()) continue;
      queue.push(k);
    }
    pump();
  }

  /** A request of any map ended: show what arrived, and ask for what is still missing now that a place is free. */
  const onStoreChange = () => {
    if (ended) return;
    notify();
    place(lastKeys, false);
  };
  store.listeners.add(onStoreChange);

  const api: TileLoader = {
    show(keys) {
      place(keys, true);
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
      store.listeners.delete(onStoreChange);
    },
  };
  return api;
}
