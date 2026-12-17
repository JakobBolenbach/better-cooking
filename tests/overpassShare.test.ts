// The Overpass request kept for the session (#674): taken over within ten minutes, a failure asked for again. Code: src/overpassShare.ts.
import { describe, expect, it } from "vitest";
import { OVERPASS_RUNNING_MS, OVERPASS_SHARE_MS, OverpassShare } from "../src/overpassShare";
import type { FetchResponse } from "../src/chains/types";

const res = (status: number, text = '{"elements":[]}'): FetchResponse => ({
  status,
  text,
  headers: {},
  bytes: text.length,
});

function setup(answers: Array<FetchResponse | Error>) {
  let t = 0;
  const calls: string[] = [];
  const share = new OverpassShare(() => t);
  const wrapped = share.wrap(async (url) => {
    calls.push(url);
    const a = answers[calls.length - 1] ?? res(200);
    if (a instanceof Error) throw a;
    return a;
  });
  return { wrapped, calls, advance: (ms: number) => (t += ms) };
}

describe("OverpassShare", () => {
  it("hands a running request to a second caller with the same address", async () => {
    const { wrapped, calls } = setup([res(200)]);
    const [a, b] = await Promise.all([wrapped("u1"), wrapped("u1")]);
    expect(a).toBe(b);
    expect(calls).toEqual(["u1"]);
  });
  it("keeps a finished answer for ten minutes, not longer, and per address", async () => {
    const { wrapped, calls, advance } = setup([]);
    await wrapped("u1");
    await wrapped("u2");
    advance(OVERPASS_SHARE_MS - 1);
    await wrapped("u1");
    expect(calls).toEqual(["u1", "u2"]);
    advance(2);
    await wrapped("u1");
    expect(calls).toEqual(["u1", "u2", "u1"]);
  });
  it("does not keep a failure: a status, a query that did not finish, a lost connection", async () => {
    const cut = res(200, '{"elements":[],"remark":"runtime error: Query timed out"}');
    const { wrapped, calls } = setup([res(502), cut, new Error("offline")]);
    await wrapped("u1");
    await new Promise((r) => setTimeout(r, 0));
    await wrapped("u1");
    await new Promise((r) => setTimeout(r, 0));
    await wrapped("u1").catch(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    await wrapped("u1");
    expect(calls).toHaveLength(4);
  });
  it("takes over a request that still runs only while it is younger than the longest wait", async () => {
    let t = 0;
    const calls: string[] = [];
    const share = new OverpassShare(() => t);
    const wrapped = share.wrap(() => {
      calls.push("x");
      return new Promise<FetchResponse>(() => undefined);
    });
    void wrapped("u1");
    t = OVERPASS_RUNNING_MS - 1;
    void wrapped("u1");
    expect(calls).toHaveLength(1);
    t = OVERPASS_RUNNING_MS + 1;
    void wrapped("u1");
    expect(calls).toHaveLength(2);
  });
  it("counts a finished answer from the time it finished", async () => {
    const { wrapped, calls, advance } = setup([]);
    await wrapped("u1");
    await new Promise((r) => setTimeout(r, 0));
    advance(OVERPASS_SHARE_MS - 1);
    await wrapped("u1");
    expect(calls).toHaveLength(1);
  });
  it("clear forgets every entry", async () => {
    let t = 0;
    const calls: string[] = [];
    const share = new OverpassShare(() => t);
    const wrapped = share.wrap(async (u) => (calls.push(u), res(200)));
    await wrapped("u1");
    share.clear();
    await wrapped("u1");
    expect(calls).toHaveLength(2);
  });
});
