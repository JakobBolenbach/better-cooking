import { describe, expect, it, vi } from "vitest";
import {
  PROJECT_URL,
  RETRY_AFTER_MS,
  createTileLoader,
  isAllowedTileAddress,
  isBlockedAnswer,
  maxAgeSeconds,
  tileUrl,
  userAgent,
  type TileFetch,
  type TileResponse,
} from "../src/tileLoader";

const png = (headers: Record<string, string> = {}): TileResponse => ({
  status: 200,
  headers: { "content-type": "image/png", "cache-control": "max-age=3600", ...headers },
  body: new Uint8Array([1, 2, 3]).buffer,
});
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
  let n = 0;
  const created: string[] = [];
  const revoked: string[] = [];
  let time = 1_000_000;
  const loader = createTileLoader({
    version: "1.2.3",
    fetch: m.fetch,
    now: () => time,
    createUrl: () => {
      const u = `blob:${++n}`;
      created.push(u);
      return u;
    },
    revokeUrl: (u) => revoked.push(u),
    ...extra,
  });
  return { ...m, loader, created, revoked, advance: (ms: number) => (time += ms) };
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
  it("turns a tile into a blob address and tells the listeners", async () => {
    const t = setup();
    const seen = vi.fn();
    t.loader.subscribe(seen);
    t.loader.show([k(1)]);
    expect(t.loader.url(k(1))).toBeUndefined();
    t.calls[0].done(png());
    await tick();
    expect(t.loader.url(k(1))).toBe("blob:1");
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
  it("keeps a tile until max-age has run out, then asks again and revokes the old address", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(png({ "cache-control": "max-age=60" }));
    await tick();
    t.advance(59_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(1);
    t.advance(2_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(2);
    expect(t.loader.url(k(1))).toBe("blob:1"); // shown until the new one arrives
    t.calls[1].done(png({ "cache-control": "max-age=60" }));
    await tick();
    expect(t.loader.url(k(1))).toBe("blob:2");
    expect(t.revoked).toEqual(["blob:1"]);
  });
  it("uses an hour when there is no max-age", async () => {
    const t = setup();
    t.loader.show([k(1)]);
    t.calls[0].done(png({ "cache-control": "public" }));
    await tick();
    t.advance(3_599_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(1);
    t.advance(2_000);
    t.loader.show([k(1)]);
    expect(t.calls).toHaveLength(2);
  });
  it("holds at most 150 tiles and revokes what it evicts, never a tile in view", async () => {
    const t = setup({ maxTiles: 3 });
    for (let i = 1; i <= 5; i++) {
      t.loader.show([k(i)]);
      t.calls[i - 1].done(png());
      await tick();
    }
    expect(t.revoked).toEqual(["blob:1", "blob:2"]);
    expect(t.loader.url(k(5))).toBe("blob:5");
    expect(t.loader.url(k(1))).toBeUndefined();
  });
  it("has a default limit of 150 tiles", async () => {
    const t = setup();
    for (let i = 0; i < 151; i++) {
      t.loader.show([k(i)]);
      t.calls[i].done(png());
      await tick();
    }
    expect(t.revoked).toEqual(["blob:1"]);
  });
  it("revokes every address on dispose and ignores late answers", async () => {
    const t = setup();
    t.loader.show([k(1), k(2)]);
    t.calls[0].done(png());
    await tick();
    t.loader.dispose();
    expect(t.revoked).toEqual(["blob:1"]);
    t.calls[1].done(png());
    await tick();
    expect(t.created).toEqual(["blob:1"]);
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
    expect(t.created).toEqual([]);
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
    expect(t.created).toEqual([]);
    expect(t.loader.failed()).toBe(3);
  });
  it("does not ask for a key outside the allowlist", () => {
    const t = setup();
    t.loader.show([{ z: 12, x: 9999, y: 0 }]);
    expect(t.calls).toHaveLength(0);
  });
});
