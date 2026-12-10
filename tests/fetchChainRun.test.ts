import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => ({ requestUrl: vi.fn() }));

import { FetchFailure, type ChainOutcome, type ChainSource } from "../src/chains/types";
import { mergeRun } from "../src/fetchMerge";
import { formatCatalog } from "../src/priceCatalogWrite";
import { chainGet, runChain } from "../src/fetchChainRun";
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
  runChain(c, null, plan, chainGet(c, transport), { ...options, ...extra });

// The timers of the guarded fetch (timeout, hold of the host) are the device's: a timer that is cleared at the end of a request never fires here.
beforeAll(() =>
  vi.stubGlobal("window", {
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
  }),
);
afterAll(() => vi.unstubAllGlobals());

describe("runChain", () => {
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
    const r = await runChain(c, null, { offers: true, wanted: [] }, get, options);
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
    const first = await runChain(c, null, { offers: true, wanted: [] }, get, options);
    const second = await runChain(c, null, { offers: true, wanted: [] }, get, options);
    expect(first.offers?.status).toBe("blocked");
    expect(second.offers?.status).toBe("blocked");
    expect(asked).toBe(1);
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
    expect(m.catalog.header.fetched).toBeUndefined();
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
  describe("what a cut of the offers and a failure of the regular part do", () => {
    const row = {
      id: "o1",
      title: "Milch",
      price: 1,
      sizeText: "1 l",
      kind: "offer" as const,
      from: "2026-11-30",
      until: "2026-12-05",
    };
    const week = { from: "2026-11-30", until: "2026-12-05" };
    const wanted = [{ key: "milch", name: "Milch" }];
    /** Offers that read a page, survive its failure and return one row as `partial` (what Aldi Nord's preview does). */
    const cutOffers = (regular: ChainSource["fetchRegular"], address = "https://www.aldi-nord.de/preview") =>
      chain({
        fetchOffers: async (_m, g) => {
          try {
            await g(address);
          } catch (e) {
            if (!(e instanceof FetchFailure)) throw e;
          }
          return { status: "partial", products: [row], urls: [], week };
        },
        fetchRegular: regular,
      });
    // The pause of one second between two requests to a host is the device's timer: here it fires at once.
    beforeAll(() =>
      vi.stubGlobal("window", {
        setTimeout: (fn: () => void) => setTimeout(fn, 0),
        clearTimeout: (id: number) => clearTimeout(id),
      }),
    );
    afterAll(() => vi.unstubAllGlobals());
    const asked = { n: 0 };
    const regularOk: ChainSource["fetchRegular"] = async () => (asked.n++, okOutcome());

    it("a 5xx on the preview keeps the offers and still asks for the regular prices", async () => {
      asked.n = 0;
      const down: Transport = async () => ({ status: 500, text: "", headers: {}, bytes: 0 });
      const r = await go(cutOffers(regularOk), { offers: true, wanted }, down);
      expect(r.offersCut).toBe(true);
      expect(asked.n).toBe(1);
      expect(r.regular?.status).toBe("ok");
      const m = mergeRun("", r);
      expect(m.catalog.offers).toHaveLength(1);
      expect(m.catalog.header.fetched).toBeUndefined();
    });
    it("a spent byte budget of the offers does not stop the regular prices: they have a budget of their own", async () => {
      asked.n = 0;
      const c = chain({
        fetchOffers: async (_m, g) => {
          await g("https://www.aldi-nord.de/a");
          try {
            await g("https://www.aldi-nord.de/b");
          } catch (e) {
            if (!(e instanceof FetchFailure) || e.kind !== "limit") throw e;
          }
          return { status: "partial", products: [row], urls: [], week };
        },
        fetchRegular: async (_m, _w, g) => {
          await g("https://www.aldi-nord.de/c");
          return regularOk(null, [], g, "");
        },
      });
      const big: Transport = async () => ({ status: 200, text: "x", headers: {}, bytes: 7 * 1024 * 1024 });
      const r = await go(c, { offers: true, wanted }, big);
      expect(r.offersCut).toBe(true);
      expect(asked.n).toBe(1);
      expect(r.regular?.status).toBe("ok");
    });
    it("a cancel or a timeout ends the whole run: no regular prices are asked for", async () => {
      asked.n = 0;
      const get = chainGet(cutOffers(regularOk), noPage);
      get.cancel();
      const r = await runChain(cutOffers(regularOk), null, { offers: true, wanted }, get, options);
      expect(asked.n).toBe(0);
      expect(r.regular).toBeUndefined();
    });
    it("a refusal, a changed page or an error in the regular part voids the offers too", async () => {
      for (const [failure, status] of [
        [new FetchFailure("blocked", "no"), "blocked"],
        [new FetchFailure("tooLarge", "big"), "changed"],
        [new Error("bug"), "error"],
      ] as const) {
        const c = chain({
          fetchOffers: async () => ({
            status: "ok",
            products: Array.from({ length: 6 }, (_, n) => ({ ...row, id: `o${n}` })),
            urls: [],
            week,
          }),
          fetchRegular: async () => {
            throw failure;
          },
        });
        const r = await go(c, { offers: true, wanted });
        const m = mergeRun("", r);
        expect(m.catalog.offers).toHaveLength(0);
        expect(m.entry.outcome.status).toBe(status);
      }
    });
    it("no connection in the regular part of a forced run keeps the remembered misses", async () => {
      const before = formatCatalog(
        {
          header: {
            chain: "aldi-nord",
            fetched: "2026-12-01T10:00",
            week,
            sources: [],
            misses: [{ key: "milch", day: "2026-12-01" }],
          },
          offers: [],
          regular: [],
        },
        "Test",
        "en",
      );
      const c = chain({
        fetchOffers: async () => ({
          status: "ok",
          products: Array.from({ length: 6 }, (_, n) => ({ ...row, id: `o${n}` })),
          urls: [],
          week,
        }),
        fetchRegular: async () => {
          throw new FetchFailure("offline", "x");
        },
      });
      const r = await go(c, { offers: true, wanted });
      expect(r.regular?.status).toBe("partial");
      expect(r.wanted).toEqual([]);
      expect(mergeRun(before, r).catalog.header.misses).toEqual([{ key: "milch", day: "2026-12-01" }]);
    });
    it("a regular part without rows or misses (a spent request limit) keeps the remembered misses of a forced run", async () => {
      const before = formatCatalog(
        {
          header: {
            chain: "aldi-nord",
            fetched: "2026-12-01T10:00",
            week,
            sources: [],
            misses: [{ key: "milch", day: "2026-12-01" }],
          },
          offers: [],
          regular: [],
        },
        "Test",
        "en",
      );
      const c = chain({
        fetchOffers: async () => ({
          status: "ok",
          products: Array.from({ length: 6 }, (_, n) => ({ ...row, id: `o${n}` })),
          urls: [],
          week,
        }),
        fetchRegular: async () => ({ status: "partial", products: [], misses: [], urls: [], note: "limit" }),
      });
      const r = await go(c, { offers: true, wanted });
      expect(r.wanted).toEqual([]);
      expect(mergeRun(before, r).catalog.header.misses).toEqual([{ key: "milch", day: "2026-12-01" }]);
    });
    it("a regular part cut at the limit clears the remembered misses only of the items it asked (#483)", async () => {
      const three = [
        { key: "milch", name: "Milch" },
        { key: "butter", name: "Butter" },
        { key: "mehl", name: "Mehl" },
      ];
      const before = formatCatalog(
        {
          header: {
            chain: "aldi-nord",
            fetched: "2026-12-01T10:00",
            week,
            sources: [],
            misses: [
              { key: "milch", day: "2026-12-01" },
              { key: "butter", day: "2026-12-01" },
              { key: "mehl", day: "2026-12-01" },
            ],
          },
          offers: [],
          regular: [],
        },
        "Test",
        "en",
      );
      const c = chain({
        fetchOffers: async () => ({
          status: "ok",
          products: Array.from({ length: 6 }, (_, n) => ({ ...row, id: `o${n}` })),
          urls: [],
          week,
        }),
        // "milch" was asked and found nothing again; "butter" gave a row; the limit came before "mehl".
        fetchRegular: async () => ({
          status: "partial",
          products: [{ ...row, id: "r1", kind: "regular" as const, item: "butter" }],
          misses: ["milch"],
          urls: [],
          note: "limit",
        }),
      });
      const r = await go(c, { offers: true, wanted: three });
      expect(r.wanted.map((w) => w.key).sort()).toEqual(["butter", "milch"]);
      const misses = mergeRun(before, r).catalog.header.misses;
      expect(misses).toContainEqual({ key: "mehl", day: "2026-12-01" });
      expect(misses).toContainEqual({ key: "milch", day: "2026-12-02" });
      expect(misses.some((m) => m.key === "butter")).toBe(false);
    });
  });
});
