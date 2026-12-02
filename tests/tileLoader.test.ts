import { describe, expect, it, vi } from "vitest";
import {
  PROJECT_URL,
  RETRY_AFTER_MS,
  BLOCK_PAUSE_MS,
  DEFAULT_MAX_AGE_S,
  MIN_RECHECK_MS,
  MAX_OPEN_REQUESTS,
  REQUEST_TIMEOUT_MS,
  createTileLoader,
  createTileStore,
  freshnessMs,
  isAllowedTileAddress,
  isBlockedAnswer,
  maxAgeSeconds,
  MAX_TILE_BYTES,
  tileUrl,
  userAgent,
  type TileFetch,
  type TileResponse,
} from "../src/tileLoader";
import { pngDataUrl } from "../src/tileStore";

// The loader uses `window.setTimeout` (popout windows); this test runs without a DOM.
vi.stubGlobal("window", globalThis);

const png = (headers: Record<string, string> = {}, tag = 1): TileResponse => ({
  status: 200,
  headers: { "content-type": "image/png", "cache-control": "max-age=3600", ...headers },
  body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, tag]).buffer,
});
/** The address the loader must give for `png(…, tag)`. */
const pic = (tag = 1) => pngDataUrl(png({}, tag).body);
const k = (x: number, y = 0, z = 12) => ({ z, x, y });

/** A transport whose answers the test settles by hand. */
function manual() {
  const calls: { url: string; headers: Record<string, string>; done: (r: TileResponse | Error) => void }[] = [];
  const fetch: TileFetch = (url, headers) =>
    new Promise((resolve, reject) => {
      calls.push({ url, headers, done: (r) => (r instanceof Error ? reject(r) : resolve(r)) });
    });
  return { calls, fetch };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(extra: Partial<Parameters<typeof createTileLoader>[0]> = {}) {
  const m = manual();
  let time = 1_000_000;
  const loader = createTileLoader({
    version: "1.2.3",
    fetch: m.fetch,
    now: () => time,
    ...extra,
  });
  return { ...m, loader, advance: (ms: number) => (time += ms) };
}

describe("addresses", () => {
  it("builds the tile address on tile.openstreetmap.org only", () => {
    expect(tileUrl({ z: 12, x: 2127, y: 1372 })).toBe("https://tile.openstreetmap.org/12/2127/1372.png");
  });
  it("refuses numbers that are no tile", () => {
    expect(tileUrl({ z: 12, x: 4096, y: 0 })).toBeNull(); // x out of range
    expect(tileUrl({ z: 12, x: -1, y: 0 })).toBeNull();
    expect(tileUrl({ z: 12, x: 1.5, y: 0 })).toBeNull();
    expect(tileUrl({ z: 20, x: 0, y: 0 })).toBeNull();
    expect(tileUrl({ z: 12, x: NaN, y: 0 })).toBeNull();
  });
  it("the allowlist takes exactly the tile host over https", () => {
    expect(isAllowedTileAddress("https://tile.openstreetmap.org/1/0/0.png")).toBe(true);
    for (const bad of [
      "http://tile.openstreetmap.org/1/0/0.png",
      "https://a.tile.openstreetmap.org/1/0/0.png",
      "https://tile.openstreetmap.org.evil.test/1/0/0.png",
      "https://evil.test/https://tile.openstreetmap.org/1/0/0.png",
      "https://user@tile.openstreetmap.org/1/0/0.png",
      "https://tile.openstreetmap.org:8443/1/0/0.png",
      "https://tile.openstreetmap.org/1/0/0.png?x=1",
      "https://tile.openstreetmap.org/1/0/0.svg",
      "https://127.0.0.1/1/0/0.png",
      "not an address",
    ])
      expect(isAllowedTileAddress(bad), bad).toBe(false);
  });
});

describe("User-Agent", () => {
  it("names the plugin, its version and the project", () => {
    expect(userAgent("1.2.0-beta.5")).toBe(`BetterCooking/1.2.0-beta.5 (Obsidian plugin; +${PROJECT_URL})`);
    expect(PROJECT_URL).toBe("https://github.com/JakobBolenbach/better-cooking");
  });
  it("does not let a strange version text into the header", () => {
    expect(userAgent("1.0\r\nX: y")).toBe(`BetterCooking/0 (Obsidian plugin; +${PROJECT_URL})`);
  });
  it("is the only header sent", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    expect(t.calls[0].headers).toEqual({ "User-Agent": userAgent("1.2.3") });
    expect(t.calls[0].url).toBe("https://tile.openstreetmap.org/12/1/0.png");
  });
});

describe("answers", () => {
  it("reads max-age and the cache words", () => {
    expect(maxAgeSeconds("max-age=94394, stale-while-revalidate=604800")).toBe(94394);
    expect(maxAgeSeconds("public, no-cache")).toBe(0);
    expect(maxAgeSeconds("no-store")).toBe(0);
    expect(maxAgeSeconds("public")).toBeNull();
    expect(maxAgeSeconds(undefined)).toBeNull();
  });
  it("sees the blocked tile by its header or a refusal status", () => {
    expect(isBlockedAnswer({ status: 200, headers: { "x-blocked": "Access denied" } })).toBe(true);
    expect(isBlockedAnswer({ status: 403, headers: {} })).toBe(true);
    expect(isBlockedAnswer({ status: 429, headers: {} })).toBe(true);
    expect(isBlockedAnswer({ status: 200, headers: {} })).toBe(false);
  });
});

describe("loading", () => {
  it("turns a tile into a data address (CSP of the startup snapshot: no blob) and tells the listeners", async () => {
    const t = setup();
    const seen = vi.fn();
    t.loader.subscribe(seen);
    t.loader.show([k(1)]);
    expect(t.loader.url(k(1))).toBeUndefined();
    t.calls[0].done(png());
    await tick();
    expect(t.loader.url(k(1))).toBe(pic(1));
    expect(t.loader.url(k(1))).toMatch(/^data:image\/png;base64,/);
    expect(seen).toHaveBeenCalled();
  });
  it("runs at most 3 requests at once and starts the next when one ends, middle tile first", async () => {
    const t = setup();
    t.loader.show([k(1), k(2), k(3), k(4), k(5)]);
    expect(t.calls.map((c) => c.url.split("/")[4])).toEqual(["1", "2", "3"]);
    t.calls[1].done(png());
    await tick();
    expect(t.calls).toHaveLength(4);
    expect(t.calls[3].url).toContain("/12/4/");
  });
  it("does not ask twice for a tile in flight, queued or loaded", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(1);
    t.calls[0].done(png());
    await tick();
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(1);
  });
  it("drops queued requests for tiles that left the view before they are sent", async () => {
    const t = setup();
    t.loader.show([k(1), k(2), k(3), k(4), k(5)]);
    t.loader.show([k(5), k(6)]); // 1-3 are in flight, 4 leaves the view
    t.calls[0].done(png());
    await tick();
    const urls = t.calls.map((c) => c.url.split("/")[4]);
    expect(urls).not.toContain("4");
    expect(urls).toContain("5");
  });
  it("keeps a tile until max-age has run out, then asks again and shows the old picture meanwhile", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(png({ "cache-control": "max-age=600" }, 1));
    await tick();
    expect(t.loader.url(k(1))).toBe(pic(1));
    t.advance(599_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(1);
    t.advance(2_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(2);
    expect(t.loader.url(k(1))).toBe(pic(1)); // shown until the new one arrives
    t.calls[1].done(png({ "cache-control": "max-age=600" }, 2));
    await tick();
    expect(t.loader.url(k(1))).toBe(pic(2));
  });
  it("uses 7 days when there is neither max-age nor Expires", async () => {
    expect(DEFAULT_MAX_AGE_S).toBe(7 * 24 * 3600);
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(png({ "cache-control": "public" }));
    await tick();
    t.advance(DEFAULT_MAX_AGE_S * 1000 - 1000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(1);
    t.advance(2_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(2);
  });
  it("reads Expires when there is no max-age", () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    expect(freshnessMs({ expires: "Thu, 01 Jan 2026 01:00:00 GMT" }, now)).toBe(3_600_000);
    expect(freshnessMs({ expires: "Wed, 31 Dec 2025 00:00:00 GMT" }, now)).toBe(0);
    expect(freshnessMs({ expires: "0" }, now)).toBe(0);
    expect(freshnessMs({ expires: "Thu, 01 Jan 2026 01:00:00 GMT", "cache-control": "max-age=10" }, now)).toBe(10_000);
    expect(freshnessMs({}, now)).toBe(DEFAULT_MAX_AGE_S * 1000);
  });
  it("does not ask again while the map is panned when the answer says no-cache", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(png({ "cache-control": "no-cache" }));
    await tick();
    for (let i = 0; i < 20; i++) {
      t.advance(1_000);
      t.loader.show([k(1)]); // a pointermove
    }
    expect(t.calls).toHaveLength(1);
    t.advance(MIN_RECHECK_MS);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(2);
  });
  it("asks an expired tile with its ETag and keeps the picture on a 304", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(
      png({ "cache-control": "max-age=600", etag: '"abc"', "last-modified": "Mon, 01 Jan 2024 00:00:00 GMT" }),
    );
    await tick();
    expect(t.loader.url(k(1))).toBe(pic(1));
    t.advance(601_000);
    t.loader.show([k(1)]);
    expect(t.calls[1].headers).toEqual({ "User-Agent": userAgent("1.2.3"), "If-None-Match": '"abc"' });
    t.calls[1].done({ status: 304, headers: { "cache-control": "max-age=600" }, body: new ArrayBuffer(0) });
    await tick();
    expect(t.loader.url(k(1))).toBe(pic(1));
    t.advance(500_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(2); // renewed by the 304
  });
  it("asks with If-Modified-Since when there is no ETag", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(png({ "cache-control": "max-age=600", "last-modified": "Mon, 01 Jan 2024 00:00:00 GMT" }));
    await tick();
    t.advance(601_000);
    t.loader.show([k(1)]);
    expect(t.calls[1].headers["If-Modified-Since"]).toBe("Mon, 01 Jan 2024 00:00:00 GMT");
  });
  it("holds at most the limit of tiles in the store and drops the oldest, never a tile in view", async () => {
    const store = createTileStore(3);
    const t = setup({ store });
    for (let i = 1; i <= 5; i++) {
      t.loader.show([k(i)]);
      t.calls[i - 1].done(png({}, i));
      await tick();
      expect(t.loader.url(k(i))).toBe(pic(i));
    }
    expect(store.tiles.size).toBe(3);
    expect(t.loader.url(k(1))).toBeUndefined();
    expect(t.loader.url(k(5))).toBe(pic(5));
  });
  it("has a default limit of 150 tiles", async () => {
    const store = createTileStore();
    const t = setup({ store });
    for (let i = 0; i < 151; i++) {
      t.loader.show([k(i)]);
      t.calls[i].done(png());
      await tick();
      t.loader.url(k(i));
    }
    expect(store.tiles.size).toBe(150);
  });
  it("a second map with the same store does not load the tiles again, and a block holds for it too", async () => {
    const store = createTileStore();
    const first = setup({ store });
    first.loader.show([k(1)]);
    first.calls[0].done(png({ "cache-control": "max-age=86400" }));
    await tick();
    first.loader.dispose(); // the map is closed
    const second = setup({ store });
    second.loader.show([k(1)]);
    expect(second.calls).toHaveLength(0);
    expect(second.loader.url(k(1))).toBe(pic(1));
    second.loader.show([k(2)]);
    second.calls[0].done(png({ "x-blocked": "Access denied" }));
    await tick();
    second.loader.dispose();
    const third = setup({ store });
    expect(third.loader.state()).toBe("blocked");
    third.loader.show([k(3)]);
    expect(third.calls).toHaveLength(0);
    third.advance(BLOCK_PAUSE_MS + 1);
    expect(third.loader.state()).toBe("ok");
  });
  it("keeps a late answer after dispose in the store, without a listener or a new request", async () => {
    const t = setup();
    t.loader.show([k(1), k(2)]);
    t.calls[0].done(png());
    await tick();
    expect(t.loader.url(k(1))).toBe(pic(1));
    t.loader.dispose();
    t.calls[1].done(png());
    await tick();
    t.loader.show([k(3)]);
    expect(t.calls).toHaveLength(2);
  });
});

describe("blocked and failed", () => {
  it("reports blocked, never shows the blocked picture and stops asking", async () => {
    const t = setup();
    t.loader.show([k(1), k(2), k(3), k(4)]);
    t.calls[0].done({ ...png(), headers: { "x-blocked": "Access denied", "content-type": "image/png" } });
    await tick();
    expect(t.loader.state()).toBe("blocked");
    expect(t.loader.url(k(1))).toBeUndefined();
    expect(t.calls).toHaveLength(3); // the fourth was never sent
    t.loader.show([k(9)]);
    expect(t.calls).toHaveLength(3);
  });
  it("counts a failed tile and tries it again only after 30 seconds", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(new Error("offline"));
    await tick();
    expect(t.loader.failed()).toBe(1);
    expect(t.loader.state()).toBe("ok");
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(1);
    t.advance(RETRY_AFTER_MS + 1);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(2);
    t.calls[1].done(png());
    await tick();
    expect(t.loader.failed()).toBe(0);
  });
  it("does not keep a server error or an empty or non-image answer", async () => {
    const t = setup();
    t.loader.show([k(1), k(2), k(3)]);
    t.calls[0].done({ ...png(), status: 500 });
    t.calls[1].done({ ...png(), body: new ArrayBuffer(0) });
    t.calls[2].done({ ...png({ "content-type": "text/html" }) });
    await tick();
    expect(t.loader.failed()).toBe(3);
  });
  it("takes only image/png, ignoring parameters, and always shows it as image/png", async () => {
    const t = setup({ parallel: 4 });
    t.loader.show([k(1), k(2), k(3), k(4)]);
    t.calls[0].done(png({ "content-type": "image/svg+xml" }));
    const noType = png();
    delete noType.headers["content-type"];
    t.calls[1].done(noType);
    t.calls[2].done(png({ "content-type": "Image/PNG; charset=binary" }));
    t.calls[3].done({ ...png(), body: new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>").buffer }); // PNG type, no PNG bytes
    await tick();
    expect(t.loader.failed()).toBe(3);
    expect(t.loader.url(k(1))).toBeUndefined();
    expect(t.loader.url(k(2))).toBeUndefined();
    expect(t.loader.url(k(4))).toBeUndefined();
    expect(t.loader.url(k(3))).toMatch(/^data:image\/png;base64,/);
  });
  it("does not keep a picture larger than the bound", async () => {
    const t = setup();
    t.loader.show([k(1), k(2)]);
    const big = (size: number) => {
      const r = png();
      const b = new Uint8Array(size);
      b.set(new Uint8Array(r.body, 0, 8));
      return { ...r, body: b.buffer };
    };
    t.calls[0].done(big(MAX_TILE_BYTES));
    t.calls[1].done(big(MAX_TILE_BYTES + 1));
    await tick();
    expect(t.loader.url(k(1))).toMatch(/^data:image\/png;base64,/);
    expect(t.loader.url(k(2))).toBeUndefined();
    expect(t.loader.failed()).toBe(1);
  });
  it("encodes a tile of any size as base64 of exactly its bytes", () => {
    const bytes = new Uint8Array(70_000).map((_, i) => (i * 7) % 256);
    const url = pngDataUrl(bytes.buffer);
    expect(Buffer.from(url.slice("data:image/png;base64,".length), "base64").equals(Buffer.from(bytes))).toBe(true);
  });
  it("does not ask for a key outside the allowlist", () => {
    const t = setup();
    t.loader.show([{ z: 12, x: 9999, y: 0 }]);
    expect(t.calls).toHaveLength(0);
  });
});

describe("two maps in one session", () => {
  it("a second loader on the same store does not open more connections than the cap, also after the first ended", async () => {
    vi.useFakeTimers();
    try {
      const store = createTileStore();
      const a = setup({ store, parallel: 4 });
      a.loader.show([k(1), k(2), k(3), k(4)]);
      expect(a.calls).toHaveLength(4); // all 4 hang
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
      a.loader.dispose();
      const b = setup({ store, parallel: 4 });
      b.loader.show([k(5), k(6)]);
      expect(b.calls).toHaveLength(0); // 4 connections are still open
      b.loader.show([k(1)]);
      expect(b.calls).toHaveLength(0); // and k(1) is not asked for twice
      a.calls[0].done(png()); // one connection ends
      await vi.advanceTimersByTimeAsync(0);
      expect(b.calls).toHaveLength(0); // k(1) is not in b's view; k(5) and k(6) left it
      b.loader.show([k(5), k(6)]);
      expect(b.calls).toHaveLength(1); // one place is free
      b.loader.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
  it("an answer that comes after dispose is stored, and the next loader does not ask for the tile again", async () => {
    const store = createTileStore();
    const a = setup({ store });
    a.loader.show([k(1)]);
    a.loader.dispose();
    a.calls[0].done(png());
    await tick();
    expect(store.tiles.has("12/1/0")).toBe(true);
    const b = setup({ store });
    b.loader.show([k(1)]);
    expect(b.calls).toHaveLength(0);
    expect(b.loader.url(k(1))).toBeDefined();
  });
  it("an open loader sees a tile that the other loader's request brings, without a request of its own", async () => {
    const store = createTileStore();
    const a = setup({ store });
    const b = setup({ store });
    a.loader.show([k(1)]);
    b.loader.show([k(1)]);
    expect(b.calls).toHaveLength(0);
    let seen = 0;
    b.loader.subscribe(() => seen++);
    a.calls[0].done(png());
    await tick();
    expect(seen).toBeGreaterThan(0);
    expect(b.loader.url(k(1))).toBeDefined();
    expect(b.calls).toHaveLength(0);
    a.loader.dispose();
    b.loader.dispose();
  });
});

describe("a request that hangs", () => {
  it("counts as failed after the timeout and frees its slot, and a late good answer is kept", async () => {
    vi.useFakeTimers();
    try {
      const t = setup({ parallel: 1 });
      t.loader.show([k(1), k(2)]);
      expect(t.calls).toHaveLength(1); // k(1) never answers
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
      expect(t.calls).toHaveLength(2); // the slot is free: the next tile is asked for
      expect(t.loader.failed()).toBe(1);
      t.calls[0].done(png()); // too late for the slot, but good
      await vi.advanceTimersByTimeAsync(0);
      expect(t.loader.url(k(1))).toBeDefined();
      expect(t.loader.failed()).toBe(0);
      await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS + 1);
      expect(t.calls).toHaveLength(2); // no second request for k(1)
      t.loader.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
  it("still counts as an open connection: no more than the cap, and no retry of its own tile", async () => {
    vi.useFakeTimers();
    try {
      const t = setup({ parallel: 1, maxOpen: 2 });
      t.loader.show([k(1), k(2), k(3)]);
      expect(t.calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1); // k(1) hung: its slot is free, its connection is not
      expect(t.calls).toHaveLength(2); // k(2): 2 connections open
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1); // k(2) hung too
      expect(t.calls).toHaveLength(2); // k(3) waits: the cap of open connections is reached
      expect(MAX_OPEN_REQUESTS).toBe(4);
      await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS + 1);
      t.loader.show([k(1), k(2), k(3)]);
      expect(t.calls).toHaveLength(2); // k(1) is not asked for again while its first request runs
      t.calls[0].done(new Error("late failure")); // the first connection ends: k(3) may go
      await vi.advanceTimersByTimeAsync(0);
      expect(t.calls.map((c) => c.url.split("/").slice(-2)[0])).toEqual(["1", "2", "3"]);
      t.loader.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
  it("is tried again by itself after the pause, at most 3 times in a row", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      t.loader.show([k(1)]);
      for (let round = 0; round < 5; round++) {
        t.calls[t.calls.length - 1].done(new Error("offline"));
        await vi.advanceTimersByTimeAsync(0);
        t.advance(RETRY_AFTER_MS + 1);
        await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS + 1);
      }
      expect(t.calls).toHaveLength(4); // the first try and 3 new ones
      t.loader.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
  it("does not queue failed tiles again on a store change, even when requests time out and fail late", async () => {
    vi.useFakeTimers();
    try {
      const t = setup({ parallel: 3, maxOpen: 3 });
      t.loader.show([k(1), k(2), k(3)]);
      expect(t.calls).toHaveLength(3);
      for (let round = 0; round < 8; round++) {
        await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1); // all hang into the timeout
        t.advance(REQUEST_TIMEOUT_MS + 1);
        for (const c of t.calls.slice(-3)) c.done(new Error("late failure")); // then the connections end with an error
        await vi.advanceTimersByTimeAsync(0);
        t.advance(RETRY_AFTER_MS + 1);
        await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS + 1);
      }
      const perTile = [1, 2, 3].map((n) => t.calls.filter((c) => c.url.split("/").slice(-2)[0] === String(n)).length);
      for (const n of perTile) expect(n).toBeLessThanOrEqual(4);
      t.loader.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
  it("stops the timer on dispose", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      t.loader.show([k(1)]);
      t.calls[0].done(new Error("offline"));
      await vi.advanceTimersByTimeAsync(0);
      t.loader.dispose();
      t.advance(RETRY_AFTER_MS + 1);
      await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS + 1);
      expect(t.calls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
