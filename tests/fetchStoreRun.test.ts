import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({ requestUrl: vi.fn() }));

import { FetchFailure, type ChainOutcome, type ChainSource } from "../src/chains/types";
import { runStore } from "../src/fetchStoreRun";
import type { FetchResponse } from "../src/chains/types";

const okOutcome = (note?: string): ChainOutcome => ({
  status: "ok",
  products: [],
  urls: [],
  ...(note ? { note } : {}),
});
const page = (text = "<html>fine page</html>"): FetchResponse => ({
  status: 200,
  text,
  headers: {},
  bytes: text.length,
});

function chain(over: Partial<ChainSource> = {}): ChainSource {
  return {
    id: "aldi-nord",
    name: "Test",
    parser: "aldi-nord@1",
    hosts: ["www.aldi-nord.de"],
    needsMarket: false,
    fetchOffers: async () => okOutcome(),
    ...over,
  };
}
const options = { today: "2026-12-02", stamp: "2026-12-02T10:00" };

describe("runStore", () => {
  it("runs the offers and the regular prices with the plan's items", async () => {
    const seen: string[] = [];
    const c = chain({
      fetchRegular: async (_m, wanted) => {
        seen.push(...wanted.map((w) => w.key));
        return okOutcome();
      },
    });
    const steps: string[] = [];
    const r = await runStore(
      c,
      null,
      { offers: true, wanted: [{ key: "milch", name: "Milch" }] },
      { ...options, onStep: (s) => steps.push(s) },
    );
    expect(steps).toEqual(["offers", "regular"]);
    expect(seen).toEqual(["milch"]);
    expect(r.offers?.status).toBe("ok");
    expect(r.regular?.status).toBe("ok");
    expect(r.wanted).toHaveLength(1);
  });
  it("does not run what is not due", async () => {
    const c = chain({
      fetchOffers: async () => {
        throw new Error("no");
      },
    });
    const r = await runStore(c, null, { offers: false, wanted: [] }, options);
    expect(r.offers).toBeUndefined();
    expect(r.regular).toBeUndefined();
  });
  it("a refusal in the offers ends the store: no regular prices are asked for after it", async () => {
    let regular = 0;
    const c = chain({
      fetchOffers: async (_m, get) => {
        await get("https://www.aldi-nord.de/angebote.html");
        return okOutcome();
      },
      fetchRegular: async () => {
        regular++;
        return okOutcome();
      },
    });
    const r = await runStore(
      c,
      null,
      { offers: true, wanted: [{ key: "a", name: "A" }] },
      {
        ...options,
        transport: async () => ({ status: 403, text: "no", headers: {}, bytes: 2 }),
      },
    );
    expect(r.offers?.status).toBe("blocked");
    expect(regular).toBe(0);
    expect(r.regular).toBeUndefined();
    expect(r.wanted).toEqual([]);
  });
  it("a throw of a chain is an error outcome, a failure its kind", async () => {
    const boom = chain({
      fetchOffers: async () => {
        throw new Error("bug");
      },
    });
    expect((await runStore(boom, null, { offers: true, wanted: [] }, options)).offers?.status).toBe("error");
    const off = chain({
      fetchOffers: async () => {
        throw new FetchFailure("offline", "x");
      },
    });
    expect((await runStore(off, null, { offers: true, wanted: [] }, options)).offers?.status).toBe("offline");
  });
  it("offers and regular prices share one guarded fetch, and the caller can cancel it", async () => {
    let cancel: (() => void) | undefined;
    const c = chain({
      fetchOffers: async (_m, get) => {
        await get("https://www.aldi-nord.de/angebote.html");
        cancel?.();
        await get("https://www.aldi-nord.de/more");
        return okOutcome();
      },
    });
    const r = await runStore(
      c,
      null,
      { offers: true, wanted: [] },
      {
        ...options,
        transport: async () => page(),
        onGet: (g) => (cancel = () => g.cancel()),
      },
    );
    expect(r.offers?.status).toBe("partial");
  });
  it("refuses an address that is not on the chain's host", async () => {
    const c = chain({
      fetchOffers: async (_m, get) => {
        await get("https://evil.example/x");
        return okOutcome();
      },
    });
    const r = await runStore(c, null, { offers: true, wanted: [] }, { ...options, transport: async () => page() });
    expect(r.offers?.status).toBe("error");
  });
});
