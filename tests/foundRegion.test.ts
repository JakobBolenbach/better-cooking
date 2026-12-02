import { describe, expect, it } from "vitest";
import { foundRegionOf } from "../src/foundRegion";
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
