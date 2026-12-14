// "Find stores", the logic (#238, ADR 0012 "Markets"): the typed line, the results in words, the name of a found store and the edit.
import { describe, expect, it } from "vitest";
import { CHAINS, chainOf } from "../src/chains";
import { NeedsTown } from "../src/chains/kauflandMarkets";
import { FetchFailure, PageChanged, type Market } from "../src/chains/types";
import { addStoreEdit, failedOf, foundOf, isAdded, parseQuery, storeNameOf } from "../src/findStores";
import { applyStoresEdit } from "../src/storesEdit";
import { planStops } from "../src/stopsPlan";
import { storeId } from "../src/storesNote";

const penny = chainOf("penny")!;
const aldi = chainOf("aldi-nord")!;
const market = (n: number, over: Partial<Market> = {}): Market => ({
  chain: "penny",
  id: String(1000 + n),
  label: `Penny, Weg ${n}, 50667 Köln`,
  zip: "50667",
  town: "Köln",
  region: "12A-03-45",
  ...over,
});

describe("parseQuery", () => {
  it("splits a postcode and a town in either order", () => {
    expect(parseQuery("50667 Köln")).toEqual({ zip: "50667", town: "Köln" });
    expect(parseQuery("  Köln   50667 ")).toEqual({ zip: "50667", town: "Köln" });
  });
  it("reads a postcode alone, a town alone, a multi-word town and a part of a postcode", () => {
    expect(parseQuery("50667")).toEqual({ zip: "50667" });
    expect(parseQuery("Berlin Spandau")).toEqual({ town: "Berlin Spandau" });
    expect(parseQuery("59 063")).toEqual({ zip: "59063" });
    expect(parseQuery("506")).toEqual({ zip: "506" });
  });
  it("gives nothing for nothing and cuts what is too long", () => {
    expect(parseQuery("  ")).toEqual({});
    expect(parseQuery("1234567890")).toEqual({ zip: "12345" });
    expect(parseQuery("x".repeat(200)).town).toHaveLength(60);
  });
});

describe("results", () => {
  it("found, at most ten, and none", () => {
    const r = foundOf(penny, { markets: Array.from({ length: 14 }, (_, i) => market(i)) });
    expect(r.status).toBe("found");
    expect(r.markets).toHaveLength(10);
    expect(foundOf(penny, { markets: [] }).status).toBe("none");
  });
  it("ambiguous shows no markets", () => {
    expect(foundOf(penny, { markets: [market(1)], ambiguous: true })).toMatchObject({
      status: "ambiguous",
      markets: [],
    });
  });
  it("maps every failure to a status", () => {
    expect(failedOf(penny, new NeedsTown("Kaufland")).status).toBe("needsTown");
    expect(failedOf(penny, new PageChanged("x")).status).toBe("changed");
    expect(failedOf(penny, new FetchFailure("blocked", "x")).status).toBe("blocked");
    expect(failedOf(penny, new FetchFailure("offline", "x")).status).toBe("offline");
    expect(failedOf(penny, new FetchFailure("server", "answer 502")).status).toBe("server");
    expect(failedOf(penny, new Error("request failed")).status).toBe("error");
    expect(failedOf(penny, new FetchFailure("timeout", "x")).status).toBe("offline");
    expect(failedOf(penny, new FetchFailure("cancelled", "x")).status).toBe("cancelled");
    expect(failedOf(penny, new Error("bug")).status).toBe("error");
  });
});

describe("store name and edit", () => {
  it("is the chain and the town, then the street, then the id", () => {
    const m = market(1);
    expect(storeNameOf(penny, m, new Set())).toBe("Penny Köln");
    expect(storeNameOf(penny, m, new Set([storeId("Penny Köln")]))).toBe("Penny Köln Weg 1");
    expect(storeNameOf(penny, m, new Set([storeId("Penny Köln"), storeId("Penny Köln Weg 1")]))).toBe(
      "Penny Köln Weg 1 1001",
    );
    expect(storeNameOf(aldi, null, new Set())).toBe("Aldi Nord");
  });
  it("reads the town from the label when the market has none", () => {
    expect(storeNameOf(penny, market(2, { town: undefined }), new Set())).toBe("Penny Köln");
  });
  it("adds the market with its regions and knows it is added", () => {
    const m = market(3, { nextRegion: "12A-04-45" });
    const text = applyStoresEdit("# Stores\n", addStoreEdit(penny, m, "Penny Köln"), "en");
    const stops = planStops(text).stops.map((s) => s.stop);
    expect(stops[0]).toMatchObject({ chainId: "penny", name: "Penny Köln", use: "yes" });
    expect(text).not.toMatch(/- Chain:|- Region:|- Prices:/);
    expect(isAdded(stops, penny, m)).toBe(true);
    expect(isAdded(stops, penny, market(4))).toBe(false);
    expect(isAdded(stops, aldi, null)).toBe(false);
  });
  it("adds Aldi Nord once, as one national entry", () => {
    const text = applyStoresEdit("# Stores\n", addStoreEdit(aldi, null, "Aldi Nord"), "en");
    const stops = planStops(text).stops.map((s) => s.stop);
    expect(stops[0]).toMatchObject({ name: "Aldi Nord", chainId: "aldi-nord" });
    expect(isAdded(stops, aldi, null)).toBe(true);
  });
  it("knows the chains", () => {
    expect(CHAINS.map((c) => c.id)).toEqual([
      "aldi-nord",
      "aldi-sued",
      "penny",
      "kaufland",
      "globus",
      "fristo",
      "lidl",
      "edeka",
      "rewe",
    ]);
  });
});
