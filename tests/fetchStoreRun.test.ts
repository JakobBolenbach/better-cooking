import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({ requestUrl: vi.fn() }));

import { FetchFailure, type ChainOutcome, type ChainSource } from "../src/chains/types";
import { mergeRun } from "../src/fetchMerge";
import { chainGet, runStore, type OffersRead } from "../src/fetchStoreRun";
import type { StorePlan } from "../src/fetchPlan";
import type { PriceGet, Transport } from "../src/priceFetch";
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
const noPage: Transport = async () => {
  throw new Error("no request expected");
};
/** One store's run with a guarded fetch of its own (what the service shares per chain). */
const go = (c: ChainSource, plan: StorePlan, transport: Transport = noPage, extra: object = {}) =>
  runStore(c, null, plan, chainGet(c, transport), { ...options, ...extra });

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
    const r = await go(c, { offers: true, wanted: [{ key: "milch", name: "Milch" }] }, noPage, {
      onStep: (s: "offers" | "regular") => steps.push(s),
    });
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
    const r = await go(c, { offers: false, wanted: [] });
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
    const r = await go(c, { offers: true, wanted: [{ key: "a", name: "A" }] }, async () => ({
      status: 403,
      text: "no",
      headers: {},
      bytes: 2,
    }));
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
    expect((await go(boom, { offers: true, wanted: [] })).offers?.status).toBe("error");
    const off = chain({
      fetchOffers: async () => {
        throw new FetchFailure("offline", "x");
      },
    });
    expect((await go(off, { offers: true, wanted: [] })).offers?.status).toBe("offline");
  });
  it("offers and regular prices share one guarded fetch, and the caller can cancel it", async () => {
    let get: PriceGet | undefined;
    const c = chain({
      fetchOffers: async (_m, g) => {
        await g("https://www.aldi-nord.de/angebote.html");
        get?.cancel();
        await g("https://www.aldi-nord.de/more");
        return okOutcome();
      },
    });
    get = chainGet(c, async () => page());
    const r = await runStore(c, null, { offers: true, wanted: [] }, get, options);
    expect(r.offers?.status).toBe("partial");
  });
  it("two stores of one chain share the fetch: after a refusal the second store sends no request", async () => {
    let asked = 0;
    const c = chain({
      fetchOffers: async (_m, get) => {
        await get("https://www.aldi-nord.de/angebote.html");
        return okOutcome();
      },
    });
    const get = chainGet(c, async () => {
      asked++;
      return { status: 403, text: "no", headers: {}, bytes: 2 };
    });
    const first = await runStore(c, null, { offers: true, wanted: [] }, get, options);
    const second = await runStore(c, null, { offers: true, wanted: [] }, get, options);
    expect(first.offers?.status).toBe("blocked");
    expect(second.offers?.status).toBe("blocked");
    expect(asked).toBe(1);
  });
  it("the offers of a market are read once per run (two stores of a chain without a market)", async () => {
    let read = 0;
    const c = chain({
      fetchOffers: async () => {
        read++;
        return okOutcome();
      },
    });
    const get = chainGet(c, noPage);
    const offerCache = new Map<string, OffersRead>();
    const steps: string[] = [];
    const extra = { ...options, offerCache, onStep: (s: string) => steps.push(s) };
    const a = await runStore(c, null, { offers: true, wanted: [] }, get, extra);
    const b = await runStore(c, null, { offers: true, wanted: [] }, get, extra);
    expect(read).toBe(1);
    expect(b.offers).toBe(a.offers);
    expect(steps).toEqual(["offers"]);
  });
  it("refuses an address that is not on the chain's host", async () => {
    const c = chain({
      fetchOffers: async (_m, get) => {
        await get("https://evil.example/x");
        return okOutcome();
      },
    });
    const r = await go(c, { offers: true, wanted: [] }, async () => page());
    expect(r.offers?.status).toBe("error");
  });
  it("a timeout on the preview keeps the offers read and asks for no regular prices (they would fail too)", async () => {
    let regularAsked = 0;
    const row = {
      id: "o1",
      title: "Milch",
      price: 1,
      sizeText: "1 l",
      kind: "offer" as const,
      from: "2026-11-30",
      until: "2026-12-05",
    };
    const c = chain({
      fetchOffers: async (_m, g) => {
        try {
          await g("https://www.aldi-nord.de/preview");
        } catch (e) {
          if (!(e instanceof FetchFailure)) throw e;
        }
        return { status: "partial", products: [row], urls: [], week: { from: "2026-11-30", until: "2026-12-05" } };
      },
      fetchRegular: async () => {
        regularAsked++;
        return okOutcome();
      },
    });
    const hang: Transport = async () => {
      throw new FetchFailure("timeout", "no answer in time");
    };
    const r = await go(c, { offers: true, wanted: [{ key: "milch", name: "Milch" }] }, hang);
    expect(regularAsked).toBe(0);
    expect(r.offersCut).toBe(true);
    expect(r.regular).toBeUndefined();
    const m = mergeRun("", r);
    expect(m.catalog.offers).toHaveLength(1);
    expect(m.entry.outcome.status).not.toBe("offline");
  });
  it("no connection in the regular part keeps the offers as a gap", async () => {
    const row = {
      id: "o1",
      title: "Milch",
      price: 1,
      sizeText: "1 l",
      kind: "offer" as const,
      from: "2026-11-30",
      until: "2026-12-05",
    };
    const c = chain({
      fetchOffers: async () => ({
        status: "ok",
        products: Array.from({ length: 6 }, (_, n) => ({ ...row, id: `o${n}` })),
        urls: [],
        week: { from: "2026-11-30", until: "2026-12-05" },
      }),
      fetchRegular: async () => {
        throw new FetchFailure("offline", "x");
      },
    });
    const r = await go(c, { offers: true, wanted: [{ key: "milch", name: "Milch" }] });
    expect(r.regular?.status).toBe("partial");
    expect(mergeRun("", r).catalog.offers).toHaveLength(6);
  });
});
