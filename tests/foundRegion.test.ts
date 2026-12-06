import { describe, expect, it } from "vitest";
import { foundRegionOf, foundRegionsOf } from "../src/foundRegion";
import type { StoresEdit } from "../src/storesEdit";

const add = (over: Partial<Extract<StoresEdit, { kind: "addFoundStore" }>> = {}): StoresEdit => ({
  kind: "addFoundStore",
  name: "Lidl Musterstadt",
  chain: "lidl",
  market: { id: "DE90001", label: "Lidl, Weg 1", region: "901", nextRegion: "902" },
  ...over,
});

describe("the region of a found store", () => {
  it("is remembered for the written edit of a market with a region of a known chain", () => {
    expect(foundRegionOf(add(), "written")).toMatchObject({
      chain: { id: "lidl" },
      entry: { id: "DE90001", region: "901", nextRegion: "902" },
    });
  });
  it("is not remembered when the note was not written, there is no region, the chain is unknown or the edit is another one", () => {
    expect(foundRegionOf(add(), "failed")).toBeUndefined();
    expect(foundRegionOf(add({ market: { id: "DE90001", label: "x" } }), "written")).toBeUndefined();
    expect(foundRegionOf(add({ chain: "nowhere" }), "written")).toBeUndefined();
    expect(foundRegionOf({ kind: "removeStore", name: "x" }, "written")).toBeUndefined();
  });
});

describe("the regions of the stores a radius search found (#402)", () => {
  const f = (id: string, over: Record<string, string> = {}) => ({
    chain: "Lidl",
    name: "Lidl",
    lat: 50.9,
    lng: 6.9,
    id,
    ...over,
  });
  it("gives the entries of the found stores that are in the table, per chain", () => {
    const found = [
      f("DE90001", { region: "901" }),
      f("DE90002", { region: "902", nextRegion: "903" }),
      f("DE90003", { region: "904" }),
    ];
    const got = foundRegionsOf(found, new Set(["DE90001", "DE90002"]));
    expect(got).toHaveLength(1);
    expect(got[0].chain.id).toBe("lidl");
    expect(got[0].entries).toEqual([
      { id: "DE90001", region: "901" },
      { id: "DE90002", region: "902", nextRegion: "903" },
    ]);
  });
  it("leaves out a store without region and a chain the plugin does not know", () => {
    const ids = new Set(["DE90001", "X1"]);
    expect(foundRegionsOf([f("DE90001")], ids)).toEqual([]);
    expect(foundRegionsOf([f("X1", { chain: "Nowhere", region: "1" })], ids)).toEqual([]);
  });
});
