// The lock per host (#387): one request in flight per host, for every guarded fetch that shares a `HostPace`; requests to different hosts overlap.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({ requestUrl: vi.fn() }));

import { createHostPace } from "../src/hostPace";
import { createPriceGet, type Transport } from "../src/priceFetch";
import { FETCH_GAP_MS } from "../src/hostPace";

const HOSTS = ["www.aldi-nord.de", "www.penny.de"];
const GAP = 30;
const LATENCY = 20;

/** A transport with a latency that records when each request started and ended. */
function recorder() {
  const log: { host: string; start: number; end: number }[] = [];
  const transport: Transport = async (url) => {
    const start = Date.now();
    await new Promise((r) => setTimeout(r, LATENCY));
    log.push({ host: new URL(url).hostname, start, end: Date.now() });
    return { status: 200, text: "<html>ok</html>", headers: {}, bytes: 15 };
  };
  return { log, transport };
}

describe("the queue per host", () => {
  beforeAll(() =>
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
    }),
  );
  afterAll(() => vi.unstubAllGlobals());

  it("never lets two callers on one host overlap, and keeps the pause from the end of the last response", async () => {
    const pace = createHostPace();
    const r = recorder();
    const mk = () =>
      createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: GAP }, { transport: r.transport, pace });
    // Three chains' guarded fetches (and a second get of one of them) ask the same host at the same moment.
    const a = mk();
    await Promise.all([
      a.get("https://www.aldi-nord.de/1"),
      mk().get("https://www.aldi-nord.de/2"),
      mk().get("https://www.aldi-nord.de/3"),
      a.budget(1000)("https://www.aldi-nord.de/4"),
    ]);
    const log = [...r.log].sort((x, y) => x.start - y.start);
    expect(log).toHaveLength(4);
    for (let i = 1; i < log.length; i++) {
      expect(log[i].start).toBeGreaterThanOrEqual(log[i - 1].end);
      // Timers may fire a millisecond early against `Date.now()`.
      expect(log[i].start - log[i - 1].end).toBeGreaterThanOrEqual(GAP - 3);
    }
  });

  it("lets requests to different hosts overlap", async () => {
    const pace = createHostPace();
    const r = recorder();
    const mk = () =>
      createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: GAP }, { transport: r.transport, pace });
    await Promise.all([mk().get("https://www.aldi-nord.de/1"), mk().get("https://www.penny.de/1")]);
    const [x, y] = r.log;
    expect(Math.max(x.start, y.start)).toBeLessThan(Math.min(x.end, y.end));
  });

  it("hands the host over in the order of the callers", async () => {
    const pace = createHostPace();
    const r = recorder();
    const order: string[] = [];
    const get = createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: 0 }, { transport: r.transport, pace }).get;
    await Promise.all(["a", "b", "c"].map((n) => get(`https://www.penny.de/${n}`).then(() => order.push(n))));
    expect(order).toEqual(["a", "b", "c"]);
  });

  it("a caller that is cancelled while it waits for the host leaves the queue and holds nothing", async () => {
    const pace = createHostPace();
    const r = recorder();
    const first = createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: 0 }, { transport: r.transport, pace });
    const second = createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: 0 }, { transport: r.transport, pace });
    const third = createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: 0 }, { transport: r.transport, pace });
    const one = first.get("https://www.penny.de/1");
    const two = second.get("https://www.penny.de/2").catch((e: unknown) => e);
    const three = third.get("https://www.penny.de/3");
    second.cancel();
    expect(await two).toMatchObject({ kind: "cancelled" });
    await Promise.all([one, three]);
    expect(r.log.map((x) => x.host)).toEqual(["www.penny.de", "www.penny.de"]);
    expect(pace.busy("www.penny.de")).toBe(false);
  });

  it("a transport that never answers holds the host for its timeout only, not for the session", async () => {
    const pace = createHostPace();
    let n = 0;
    const transport: Transport = (url) =>
      ++n === 1 ? new Promise(() => undefined) : Promise.resolve({ status: 200, text: url, headers: {}, bytes: 3 });
    const mk = () =>
      createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: 0, timeoutMs: 40 }, { transport, pace });
    const hung = mk()
      .get("https://www.penny.de/1")
      .catch((e: unknown) => e);
    const next = mk().get("https://www.penny.de/2");
    expect(await hung).toMatchObject({ kind: "timeout" });
    expect(await next).toMatchObject({ status: 200 });
    expect(pace.busy("www.penny.de")).toBe(false);
  });

  it("is free again after a failed request and after a refusal", async () => {
    const pace = createHostPace();
    const bad: Transport = async () => {
      throw new Error("down");
    };
    const f = createPriceGet({ hosts: HOSTS, maxBytes: 1_000_000, gapMs: 0 }, { transport: bad, pace });
    await expect(f.get("https://www.penny.de/1")).rejects.toMatchObject({ kind: "offline" });
    expect(pace.busy("www.penny.de")).toBe(false);
  });
});

describe("HostPace", () => {
  it("grants at once when free, queues the next, and passes the host on in order", async () => {
    const pace = createHostPace();
    const one = pace.claim("h");
    const two = pace.claim("h");
    const three = pace.claim("h");
    expect([one.immediate, two.immediate, three.immediate]).toEqual([true, false, false]);
    const seen: number[] = [];
    void two.granted.then(() => seen.push(2));
    void three.granted.then(() => seen.push(3));
    await Promise.resolve();
    expect(seen).toEqual([]);
    one.release();
    one.release();
    await Promise.resolve();
    expect(seen).toEqual([2]);
    two.release();
    await Promise.resolve();
    expect(seen).toEqual([2, 3]);
    three.release();
    expect(pace.busy("h")).toBe(false);
  });
  it("a claim released while it waits is skipped", async () => {
    const pace = createHostPace();
    const one = pace.claim("h");
    const two = pace.claim("h");
    const three = pace.claim("h");
    two.release();
    one.release();
    await three.granted;
    expect(pace.busy("h")).toBe(true);
    three.release();
    expect(pace.busy("h")).toBe(false);
  });
  it("keeps hosts apart", () => {
    const pace = createHostPace();
    expect(pace.claim("a").immediate).toBe(true);
    expect(pace.claim("b").immediate).toBe(true);
  });
});

describe("the pause of a price fetch", () => {
  it("is half a second per host (one constant)", () => {
    expect(FETCH_GAP_MS).toBe(500);
  });
});
