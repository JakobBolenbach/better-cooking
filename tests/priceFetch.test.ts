import { describe, expect, it } from "vitest";
import { FetchFailure, type FetchResponse } from "../src/chains/types";
import { createHostPace } from "../src/hostPace";
import { checkAddress, createPriceGet, type Clock, type PriceFetchConfig, type Transport } from "../src/priceFetch";

const HOSTS = ["www.aldi-nord.de", "other.example.com"];
const page = (text = "<html>ok</html>", status = 200, headers: Record<string, string> = {}): FetchResponse => ({
  status,
  text,
  headers,
  bytes: text.length,
});

/** A clock that only moves when somebody sleeps; `starts` records the time of each request. */
function fakeClock() {
  let t = 1_000_000;
  const sleeps: number[] = [];
  const timers: { ms: number; fn: () => void; live: boolean }[] = [];
  const clock: Clock = {
    now: () => t,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    after: (ms, fn) => {
      const timer = { ms, fn, live: true };
      timers.push(timer);
      return () => (timer.live = false);
    },
  };
  return { clock, sleeps, timers, tick: (ms: number) => (t += ms) };
}

function setup(
  answer: (url: string, n: number) => FetchResponse | Promise<FetchResponse> = () => page(),
  config: Partial<PriceFetchConfig> = {},
) {
  const fc = fakeClock();
  const calls: { url: string; at: number }[] = [];
  const transport: Transport = async (url) => {
    calls.push({ url, at: fc.clock.now() });
    return answer(url, calls.length);
  };
  const f = createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, ...config }, { transport, clock: fc.clock });
  return { ...f, calls, ...fc };
}

describe("checkAddress", () => {
  it("accepts https addresses of listed hosts", () => {
    expect(checkAddress("https://www.aldi-nord.de/angebote.html", HOSTS).pathname).toBe("/angebote.html");
    expect(checkAddress("https://WWW.ALDI-NORD.DE/x", HOSTS).hostname).toBe("www.aldi-nord.de");
  });

  it("refuses everything else", () => {
    for (const a of [
      "http://www.aldi-nord.de/x",
      "https://aldi-nord.de/x",
      "https://sub.www.aldi-nord.de/x",
      "https://www.aldi-nord.de.evil.example/x",
      "https://evil.example/x",
      "https://www.aldi-nord.de:8443/x",
      "https://user:pw@www.aldi-nord.de/x",
      "https://user@www.aldi-nord.de/x",
      "ftp://www.aldi-nord.de/x",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "//www.aldi-nord.de/x",
      "/angebote.html",
      "not an address",
      "",
      "https://127.0.0.1/x",
      "https://localhost/x",
    ])
      expect(() => checkAddress(a, HOSTS), a).toThrow(FetchFailure);
  });

  it("refuses a listed host that is not public", () => {
    expect(() => checkAddress("https://127.0.0.1/x", ["127.0.0.1"])).toThrow(FetchFailure);
    expect(() => checkAddress("https://localhost/x", ["localhost"])).toThrow(FetchFailure);
  });
});

describe("createPriceGet", () => {
  it("sends only the address to the transport and counts requests, pages, bytes and urls", async () => {
    const seen: unknown[][] = [];
    const fc = fakeClock();
    const f = createPriceGet(
      { hosts: HOSTS, maxBytes: 1000 },
      { transport: async (...a) => (seen.push(a), page("abc")), clock: fc.clock },
    );
    await f.get("https://www.aldi-nord.de/a");
    await f.get("https://www.aldi-nord.de/p", { product: true });
    expect(seen).toEqual([["https://www.aldi-nord.de/a"], ["https://www.aldi-nord.de/p"]]);
    expect(f.stats()).toEqual({
      requests: 2,
      productPages: 1,
      bytes: 6,
      urls: ["https://www.aldi-nord.de/a", "https://www.aldi-nord.de/p"],
    });
  });

  it("does not call the transport for a refused address", async () => {
    const s = setup();
    await expect(s.get("https://evil.example/x")).rejects.toMatchObject({ kind: "refused" });
    await expect(s.get("http://www.aldi-nord.de/x")).rejects.toMatchObject({ kind: "refused" });
    expect(s.calls).toEqual([]);
    expect(s.stats().requests).toBe(0);
  });

  it("waits at least one second between requests to the same host, not between hosts", async () => {
    const s = setup();
    await s.get("https://www.aldi-nord.de/a");
    await s.get("https://www.aldi-nord.de/b");
    await s.get("https://other.example.com/c");
    await s.get("https://www.aldi-nord.de/d");
    const [a, b, c, d] = s.calls.map((x) => x.at);
    expect(b - a).toBeGreaterThanOrEqual(1000);
    expect(c - b).toBeLessThan(1000);
    expect(d - b).toBeGreaterThanOrEqual(1000);
  });

  it("does not wait when enough time has passed anyway", async () => {
    const s = setup();
    await s.get("https://www.aldi-nord.de/a");
    s.tick(5000);
    await s.get("https://www.aldi-nord.de/b");
    expect(s.sleeps).toEqual([]);
  });

  it("runs one request at a time even when the caller does not wait", async () => {
    let running = 0;
    let most = 0;
    const s = setup(async () => {
      running++;
      most = Math.max(most, running);
      await Promise.resolve();
      await Promise.resolve();
      running--;
      return page();
    });
    await Promise.all(["a", "b", "c", "d"].map((p) => s.get(`https://www.aldi-nord.de/${p}`)));
    expect(most).toBe(1);
    expect(s.calls.map((c) => c.url.slice(-1))).toEqual(["a", "b", "c", "d"]);
  });

  it("one failed request does not stop the ones queued behind it", async () => {
    const s = setup((url) => (url.endsWith("/a") ? page("x", 500) : page()));
    const results = await Promise.allSettled([
      s.get("https://www.aldi-nord.de/a"),
      s.get("https://www.aldi-nord.de/b"),
    ]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
  });

  it("stops when the byte budget is spent; the last response may go over it", async () => {
    const s = setup(() => page("x".repeat(400)), { maxBytes: 1000 });
    for (const p of ["a", "b", "c"]) await s.get(`https://www.aldi-nord.de/${p}`);
    expect(s.stats().bytes).toBe(1200);
    await expect(s.get("https://www.aldi-nord.de/d")).rejects.toMatchObject({ kind: "limit" });
    expect(s.calls).toHaveLength(3);
  });

  it("limits requests and product pages", async () => {
    const s = setup(() => page(), { maxRequests: 3, maxProductPages: 2 });
    await s.get("https://www.aldi-nord.de/a", { product: true });
    await s.get("https://www.aldi-nord.de/b", { product: true });
    await expect(s.get("https://www.aldi-nord.de/c", { product: true })).rejects.toMatchObject({ kind: "limit" });
    await s.get("https://www.aldi-nord.de/c");
    await expect(s.get("https://www.aldi-nord.de/d")).rejects.toMatchObject({ kind: "limit" });
    expect(s.calls).toHaveLength(3);
  });

  it("discards a response over the size cap but counts its bytes", async () => {
    const s = setup(() => ({ ...page(), bytes: 9 * 1024 * 1024 }));
    await expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "tooLarge" });
    expect(s.stats().bytes).toBe(9 * 1024 * 1024);
  });

  it("returns 2xx, 404 and 410", async () => {
    const s = setup((url) => page("", url.endsWith("/a") ? 404 : url.endsWith("/b") ? 410 : 200));
    expect((await s.get("https://www.aldi-nord.de/a")).status).toBe(404);
    expect((await s.get("https://www.aldi-nord.de/b")).status).toBe(410);
    expect((await s.get("https://www.aldi-nord.de/c")).status).toBe(200);
  });

  it("calls a refusal blocked and does not try again", async () => {
    for (const [status, headers] of [
      [401, {}],
      [403, {}],
      [429, {}],
      [503, {}],
      [200, { "cf-mitigated": "challenge" }],
    ] as const) {
      const s = setup(() => page("<html></html>", status, { ...headers }));
      await expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "blocked" });
      expect(s.calls).toHaveLength(1);
    }
  });

  it("asks a host that refused no more in the same run, whatever the address", async () => {
    const s = setup((url) => (url.endsWith("/a") ? page("x", 429) : page()));
    await expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "blocked" });
    await expect(s.get("https://www.aldi-nord.de/b", { product: true })).rejects.toMatchObject({ kind: "blocked" });
    await expect(s.budget(1000)("https://www.aldi-nord.de/c")).rejects.toMatchObject({ kind: "blocked" });
    expect(s.calls).toHaveLength(1);
  });

  it("calls a challenge page blocked", async () => {
    const s = setup(() => page("<title>Access Denied</title>"));
    await expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "blocked" });
  });

  it("calls a server error a server failure and a transport error offline", async () => {
    const s = setup((url) => {
      if (url.endsWith("/a")) return page("", 500);
      throw new Error("net::ERR_INTERNET_DISCONNECTED");
    });
    await expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "server" });
    await expect(s.get("https://www.aldi-nord.de/b")).rejects.toMatchObject({ kind: "offline" });
  });

  it("gives up after the timeout", async () => {
    const s = setup(() => new Promise<FetchResponse>(() => undefined), { timeoutMs: 5000 });
    const done = expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "timeout" });
    await Promise.resolve();
    await Promise.resolve();
    // The timeout, and the hold of the host that ends at the same time (a hung transport must not lock a host for the session).
    expect(s.timers.map((t) => t.ms)).toEqual([5000, 5000]);
    s.timers[0].fn();
    await done;
  });

  it("gives one request its own timeout, and every other request keeps the client's (#660)", async () => {
    const s = setup(() => new Promise<FetchResponse>(() => undefined), { timeoutMs: 5000 });
    const slow = expect(s.get("https://www.aldi-nord.de/a", { timeoutMs: 60_000 })).rejects.toMatchObject({
      kind: "timeout",
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(s.timers.map((t) => t.ms)).toEqual([60_000, 60_000]);
    s.timers[0].fn();
    await slow;
    const other = setup(() => new Promise<FetchResponse>(() => undefined), { timeoutMs: 5000 });
    const plain = expect(other.get("https://www.aldi-nord.de/b")).rejects.toMatchObject({ kind: "timeout" });
    await Promise.resolve();
    await Promise.resolve();
    expect(other.timers.map((t) => t.ms)).toEqual([5000, 5000]);
    other.timers[0].fn();
    await plain;
  });

  it("cuts a longer wish for a timeout to 60 seconds", async () => {
    const s = setup(() => new Promise<FetchResponse>(() => undefined), { timeoutMs: 5000 });
    const done = expect(s.get("https://www.aldi-nord.de/a", { timeoutMs: 600_000 })).rejects.toMatchObject({
      kind: "timeout",
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(s.timers.map((t) => t.ms)).toEqual([60_000, 60_000]);
    s.timers[0].fn();
    await done;
  });

  it("cancels the timer when the answer comes in time", async () => {
    const s = setup();
    await s.get("https://www.aldi-nord.de/a");
    expect(s.timers.every((t) => !t.live)).toBe(true);
  });

  it("cancel stops the queued requests and every later one", async () => {
    let release: (r: FetchResponse) => void = () => undefined;
    const s = setup((url) => (url.endsWith("/a") ? new Promise<FetchResponse>((r) => (release = r)) : page()));
    const first = s.get("https://www.aldi-nord.de/a");
    const second = s.get("https://www.aldi-nord.de/b");
    const firstDone = expect(first).rejects.toMatchObject({ kind: "cancelled" });
    const secondDone = expect(second).rejects.toMatchObject({ kind: "cancelled" });
    await Promise.resolve();
    s.cancel();
    release(page());
    await firstDone;
    await secondDone;
    await expect(s.get("https://www.aldi-nord.de/c")).rejects.toMatchObject({ kind: "cancelled" });
    expect(s.calls.map((c) => c.url.slice(-1))).toEqual(["a"]);
  });

  it("ended is true after a cancel or a timeout only, not after a spent byte budget or a lost connection", async () => {
    const spent = setup(() => page("x".repeat(400)), { maxBytes: 100 });
    await spent.get("https://www.aldi-nord.de/a");
    await expect(spent.get("https://www.aldi-nord.de/b")).rejects.toMatchObject({ kind: "limit" });
    expect(spent.ended()).toBe(false);
    const down = setup(() => page("", 500));
    await expect(down.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "server" });
    expect(down.ended()).toBe(false);
    const hang = setup(() => new Promise<FetchResponse>(() => undefined), { timeoutMs: 5000 });
    const done = expect(hang.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "timeout" });
    await Promise.resolve();
    await Promise.resolve();
    hang.timers[0].fn();
    await done;
    expect(hang.ended()).toBe(true);
    const cancelled = setup();
    cancelled.cancel();
    expect(cancelled.ended()).toBe(true);
  });

  it("cancel ends a request in flight at once, without waiting for its answer", async () => {
    const s = setup(() => new Promise<FetchResponse>(() => undefined));
    const first = expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "cancelled" });
    await Promise.resolve();
    await Promise.resolve();
    s.cancel();
    await first;
  });

  it("a timeout ends the run: no second request is sent next to the one still in flight", async () => {
    const s = setup(() => new Promise<FetchResponse>(() => undefined), { timeoutMs: 5000 });
    const first = expect(s.get("https://www.aldi-nord.de/a")).rejects.toMatchObject({ kind: "timeout" });
    await Promise.resolve();
    await Promise.resolve();
    s.timers[0].fn();
    await first;
    await expect(s.get("https://www.aldi-nord.de/b")).rejects.toMatchObject({ kind: "timeout" });
    await expect(s.budget(1000)("https://www.aldi-nord.de/c")).rejects.toMatchObject({ kind: "timeout" });
    expect(s.calls.map((c) => c.url.slice(-1))).toEqual(["a"]);
  });

  it("budget() gives a get with its own byte budget but the same pause, request limit and cancel", async () => {
    const s = setup(() => page("x".repeat(100)), { maxBytes: 100, maxRequests: 3 });
    const other = s.budget(1000);
    await s.get("https://www.aldi-nord.de/a");
    await expect(s.get("https://www.aldi-nord.de/b")).rejects.toMatchObject({ kind: "limit" });
    await other("https://www.aldi-nord.de/c");
    // The pause between the two gets of the same host was kept, the request counter is shared.
    expect(s.calls[1].at - s.calls[0].at).toBeGreaterThanOrEqual(1000);
    await other("https://www.aldi-nord.de/d");
    await expect(other("https://www.aldi-nord.de/e")).rejects.toMatchObject({ kind: "limit" });
    expect(s.stats().requests).toBe(3);
    s.cancel();
    await expect(other("https://www.aldi-nord.de/f")).rejects.toMatchObject({ kind: "cancelled" });
  });
});

describe("a pace shared between two PriceGets (store search and price fetch)", () => {
  it("keeps the pause of a host across the hand-over from one run to the next", async () => {
    const fc = fakeClock();
    const pace = createHostPace();
    const at: number[] = [];
    const transport: Transport = async () => {
      at.push(fc.clock.now());
      return page();
    };
    const mk = () => createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000 }, { transport, clock: fc.clock, pace });
    await mk().get("https://www.aldi-nord.de/a");
    await mk().get("https://www.aldi-nord.de/b");
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(1000);
    // Without a shared pace the second one would not wait.
    const lone = createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000 }, { transport, clock: fc.clock });
    await lone.get("https://www.aldi-nord.de/c");
    expect(at[2] - at[1]).toBeLessThan(1000);
  });
  it("does not send a second request to a host while one that a cancel stopped waiting for still runs", async () => {
    const fc = fakeClock();
    const pace = createHostPace();
    let finish: () => void = () => undefined;
    const calls: string[] = [];
    const transport: Transport = (url) => {
      calls.push(url);
      return calls.length === 1 ? new Promise((resolve) => (finish = () => resolve(page()))) : Promise.resolve(page());
    };
    const mk = () => createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000 }, { transport, clock: fc.clock, pace });
    const first = mk();
    const pending = first.get("https://www.aldi-nord.de/a");
    await Promise.resolve();
    first.cancel();
    await expect(pending).rejects.toMatchObject({ kind: "cancelled" });
    const second = mk().get("https://www.aldi-nord.de/b");
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toEqual(["https://www.aldi-nord.de/a"]);
    finish();
    await second;
    expect(calls).toHaveLength(2);
  });
});
