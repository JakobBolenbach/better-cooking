// "Find stores" in the app (#238): one search per ticked chain, only those, in order; a failure of one chain is its own result; a cancel.
import { describe, expect, it } from "vitest";
import type { ChainSource, Market } from "../src/chains/types";
import { FetchFailure } from "../src/chains/types";
import { StoreFinder } from "../src/findStoresService";

const fake = (id: ChainSource["id"], find?: ChainSource["findMarkets"]): ChainSource => ({
  id,
  name: id,
  parser: `${id}@1`,
  hosts: [`${id}.example`],
  needsMarket: !!find,
  findMarkets: find,
  fetchOffers: async () => ({ status: "ok", products: [], urls: [] }),
});
const m = (id: string): Market => ({ chain: "penny", id, label: "x", zip: "50667", town: "Köln" });

describe("StoreFinder", () => {
  it("asks only the given chains with the query and never one without markets", async () => {
    const asked: string[] = [];
    const queries: unknown[] = [];
    const chains = [
      fake("aldi-nord"),
      fake("penny", async (q) => (queries.push(q), asked.push("penny"), { markets: [m("1234")] })),
      fake("kaufland", async () => (asked.push("kaufland"), { markets: [] })),
    ];
    const steps: string[] = [];
    const r = await new StoreFinder(undefined, undefined, undefined, () => true).search(
      { zip: "50667", town: "Köln" },
      chains,
      (p) => steps.push(p.asking),
    );
    expect(asked).toEqual(["penny", "kaufland"]);
    expect(queries).toEqual([{ zip: "50667", town: "Köln" }]);
    expect(r.map((x) => [x.chain.id, x.status])).toEqual([
      ["penny", "found"],
      ["kaufland", "none"],
    ]);
    expect(steps).toEqual(["penny", "kaufland", ""]);
  });
  it("sends nothing when no chain is given", async () => {
    expect(
      await new StoreFinder(undefined, undefined, undefined, () => true).search({ zip: "1" }, [], () => {}),
    ).toEqual([]);
  });
  it("a refusal or a bug of one chain is that chain's result, the others go on", async () => {
    const chains = [
      fake("penny", async () => Promise.reject(new FetchFailure("blocked", "no"))),
      fake("kaufland", async () => Promise.reject(new Error("bug"))),
      fake("globus", async () => ({ markets: [m("a/b")] })),
    ];
    const r = await new StoreFinder(undefined, undefined, undefined, () => true).search(
      { town: "Köln" },
      chains,
      () => {},
    );
    expect(r.map((x) => x.status)).toEqual(["blocked", "error", "found"]);
  });
  it("a cancel ends the search: the chains not asked yet are cancelled and nothing is sent to them", async () => {
    const finder = new StoreFinder(undefined, undefined, undefined, () => true);
    let secondAsked = false;
    const chains = [
      fake("penny", async () => (finder.cancel(), { markets: [m("1234")] })),
      fake("kaufland", async () => ((secondAsked = true), { markets: [] })),
    ];
    const r = await finder.search({ town: "Köln" }, chains, () => {});
    expect(secondAsked).toBe(false);
    expect(r.map((x) => x.status)).toEqual(["found", "cancelled"]);
  });
  it("a new search after a cancel runs again", async () => {
    const finder = new StoreFinder(undefined, undefined, undefined, () => true);
    finder.cancel();
    const r = await finder.search({ town: "Köln" }, [fake("penny", async () => ({ markets: [] }))], () => {});
    expect(r[0].status).toBe("none");
  });
});
