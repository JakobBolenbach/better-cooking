// The session store of the map tiles and the pure parts of an answer (issue #320, ADR 0012 "Stores on a map"): what is kept in memory, how long,
// what counts as a picture or as "Access blocked", and one request with a timeout. The rules for requests are in src/tileLoader.ts, which uses
// this. No Obsidian import. Tests: tests/tileLoader.test.ts.

export const MAX_CACHED_TILES = 150;
/** A picture larger than this is not kept (a real tile is 1 to 60 KB); with the 150 tiles of the store it bounds the memory at about 50 MB. */
export const MAX_TILE_BYTES = 256 * 1024;
/** How long a tile without `max-age` and `Expires` is kept, in seconds (the tile usage policy asks for at least 7 days). */
export const DEFAULT_MAX_AGE_S = 7 * 24 * 3600;
/** After an "Access blocked" answer the maps do not ask for this long. */
export const BLOCK_PAUSE_MS = 60 * 60_000;

export interface TileResponse {
  status: number;
  /** Header names in lower case. */
  headers: Record<string, string>;
  body: ArrayBuffer;
}

/** One tile kept in memory: the picture as a `data:image/png;base64,` address, when it expires and what is needed to ask whether it is still good. */
export interface StoredTile {
  dataUrl: string;
  expires: number;
  loadedAt: number;
  etag?: string;
  lastModified?: string;
}

/** The session cache of tile pictures and the block status: at most `maxTiles` tiles, the least recently used go first. */
export interface TileStore {
  tiles: Map<string, StoredTile>;
  blockedUntil: number;
  maxTiles: number;
  /**
   * Tiles whose real request has not ended yet, hung ones included (the in-flight set of the session). It lives here, not in a loader, so that
   * the cap of open connections and the "already asked" check hold across maps: a map that is closed and opened again starts no second request.
   */
  open: Set<string>;
  /** Called when a request of any map ended (and its answer, if it still counted, is in the store); the open loaders look again. */
  listeners: Set<() => void>;
}

export function createTileStore(maxTiles = MAX_CACHED_TILES): TileStore {
  return { tiles: new Map(), blockedUntil: 0, maxTiles, open: new Set(), listeners: new Set() };
}

/** The store of the plugin session: it outlives a single map, so closing and opening the map does not load every tile again. */
export const sessionTileStore: TileStore = createTileStore();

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

/** The bytes as a `data:image/png` address. Not a `blob:` address: Obsidian copies the page into its startup snapshot, whose CSP (`img-src app: data:`) blocks blob pictures. */
export function pngDataUrl(body: ArrayBuffer): string {
  const bytes = new Uint8Array(body);
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(text)}`;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Is this answer a PNG picture: status 200, content type exactly `image/png` (parameters ignored; none counts as wrong) the PNG signature and at most `MAX_TILE_BYTES`? */
export function isPngAnswer(r: TileResponse): boolean {
  const type = (r.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (
    r.status !== 200 ||
    type !== "image/png" ||
    r.body.byteLength < PNG_SIGNATURE.length ||
    r.body.byteLength > MAX_TILE_BYTES
  )
    return false;
  const head = new Uint8Array(r.body, 0, PNG_SIGNATURE.length);
  return PNG_SIGNATURE.every((b, i) => head[i] === b);
}

export type AnswerOutcome = "blocked" | "renewed" | "stored" | "failed";

/**
 * Puts an answer into the store: a block answer sets the pause, a 304 renews the tile that was asked about, a PNG replaces it (always as `image/png`), anything else changes nothing. The tile goes last in line for eviction when it is renewed or stored.
 */
export function applyAnswer(
  store: TileStore,
  id: string,
  r: TileResponse,
  old: StoredTile | undefined,
  t: number,
): AnswerOutcome {
  if (isBlockedAnswer(r)) {
    store.blockedUntil = t + BLOCK_PAUSE_MS;
    return "blocked";
  }
  if (r.status === 304 && old) {
    store.tiles.delete(id);
    store.tiles.set(id, { ...old, expires: t + freshnessMs(r.headers, t), loadedAt: t });
    return "renewed";
  }
  if (!isPngAnswer(r)) return "failed";
  store.tiles.delete(id);
  store.tiles.set(id, {
    dataUrl: pngDataUrl(r.body),
    expires: t + freshnessMs(r.headers, t),
    loadedAt: t,
    etag: r.headers["etag"],
    lastModified: r.headers["last-modified"],
  });
  return "stored";
}

/** The reason `answer` of `startRequest` rejects with when the time is up (the request itself goes on). */
export class RequestTimeout extends Error {}

/**
 * Sends a request. `answer` settles with the answer or rejects after the timeout (with a `RequestTimeout`); `done` settles when the real request
 * ends (it cannot be cancelled) with its answer, or null if it failed, so that the caller can keep counting it as open and still use a late answer.
 */
export function startRequest(
  call: () => Promise<TileResponse>,
  timeoutMs: number,
): { answer: Promise<TileResponse>; done: Promise<TileResponse | null> } {
  let p: Promise<TileResponse>;
  try {
    p = call();
  } catch (e) {
    p = Promise.reject(e instanceof Error ? e : new Error("request failed"));
  }
  const done = p.then(
    (r) => r,
    () => null,
  );
  const answer = new Promise<TileResponse>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new RequestTimeout("timeout")), timeoutMs);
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
  return { answer, done };
}
