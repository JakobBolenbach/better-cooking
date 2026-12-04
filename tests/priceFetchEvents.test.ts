// The per-request events of the guarded fetch (issue #393): what the bar's counts are built from. Sent when a request goes out, done when it ended, with the time
// of the answer only when one came; a request that was refused before it was sent makes no event.
import { describe, expect, it } from "vitest";
import { FetchFailure, type FetchResponse } from "../src/chains/types";
import { createPriceGet, type Clock, type Transport } from "../src/priceFetch";
import type { RequestEvent } from "../src/fetchProgress";

const HOSTS = ["www.aldi-nord.de"];
const URL1 = "https://www.aldi-nord.de/a";
const ok = (text = "ok", status = 200): FetchResponse => ({ status, text, headers: {}, bytes: text.length });

function setup(answer: (n: number) => FetchResponse | Promise<FetchResponse>, config: { maxRequests?: number } = {}) {
  let t = 5_000;
  const clock: Clock = {
    now: () => t,
    sleep: async (ms) => void (t += ms),
    after: () => () => undefined,
  };
  let n = 0;
  const transport: Transport = async () => {
    n++;
    t += 300;
    return answer(n);
  };
  const events: RequestEvent[] = [];
  const f = createPriceGet(
    { hosts: HOSTS, maxBytes: 1_000_000, gapMs: 500, ...config },
    { transport, clock, onRequest: (e) => void events.push(e) },
  );
  return { ...f, events };
}

describe("onRequest", () => {
  it("tells sent and done for each request, with the answer time in ms", async () => {
    const f = setup(() => ok());
    await f.get(URL1);
    await f.get(URL1);
    expect(f.events.map((e) => e.phase)).toEqual(["sent", "done", "sent", "done"]);
    expect(f.events.filter((e) => e.phase === "done")).toEqual([
      { phase: "done", ms: 300 },
      { phase: "done", ms: 300 },
    ]);
  });

  it("passes the hint of the chain on and nothing else of the request", async () => {
    const f = setup(() => ok());
    await f.get(URL1, { ahead: 4 });
    await f.get(URL1, { ahead: 2, open: true });
    await f.get(URL1);
    expect(f.events.filter((e) => e.phase === "sent")).toEqual([
      { phase: "sent", ahead: 4, open: undefined },
      { phase: "sent", ahead: 2, open: true },
      { phase: "sent", ahead: undefined, open: undefined },
    ]);
    expect(JSON.stringify(f.events)).not.toContain("aldi-nord");
  });

  it("counts a refusal as done with the time of its answer, a lost connection as done without one", async () => {
    const f = setup((n) => (n === 1 ? ok("denied", 403) : Promise.reject(new Error("offline"))));
    await expect(f.get(URL1)).rejects.toBeInstanceOf(FetchFailure);
    expect(f.events).toEqual([
      { phase: "sent", ahead: undefined, open: undefined },
      { phase: "done", ms: 300 },
    ]);
    const g = setup(() => Promise.reject(new Error("offline")));
    await expect(g.get(URL1)).rejects.toBeInstanceOf(FetchFailure);
    expect(g.events.at(-1)).toEqual({ phase: "done" });
  });

  it("makes no event for a request that was refused before it was sent", async () => {
    const f = setup(() => ok(), { maxRequests: 1 });
    await f.get(URL1);
    await expect(f.get(URL1)).rejects.toMatchObject({ kind: "limit" });
    await expect(f.get("https://evil.example/x")).rejects.toMatchObject({ kind: "refused" });
    expect(f.events).toHaveLength(2);
  });
});
