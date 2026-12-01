import { describe, expect, it } from "vitest";
import { startValues, storeEditOf } from "../src/ui/storesDraft";
import type { StoreInfo } from "../src/storesNote";

const lidl: StoreInfo = { id: "lidl", name: "Lidl", place: "Berlin", km: 1.5, tips: [], inNote: true, other: false };

describe("storeEditOf", () => {
  it("sends only the changed fields, each with the value the form was opened on", () => {
    const v = { ...startValues(lidl), km: "2,5" };
    expect(storeEditOf(lidl, v)).toEqual({
      kind: "saveStore",
      name: "Lidl",
      was: "Lidl",
      km: { from: 1.5, to: 2.5 },
    });
  });
  it("is nothing when nothing changed", () => {
    expect(storeEditOf(lidl, startValues(lidl))).toBeNull();
  });
  it("a store whose distance could not be read starts empty and keeps its line unless the distance is typed", () => {
    const odd = { ...lidl, km: undefined };
    expect(startValues(odd).km).toBe("");
    expect(storeEditOf(odd, { ...startValues(odd), place: "Köln" })).toMatchObject({
      place: { from: "Berlin", to: "Köln" },
    });
    expect(storeEditOf(odd, { ...startValues(odd), place: "Köln" })).not.toHaveProperty("km");
    expect(storeEditOf(odd, { ...startValues(odd), km: "3" })).toMatchObject({ km: { from: undefined, to: 3 } });
  });
  it("a new store is always written, with the name only when nothing else is typed", () => {
    expect(storeEditOf(null, { name: " Aldi ", place: "", km: "" })).toEqual({
      kind: "saveStore",
      name: "Aldi",
      was: undefined,
    });
  });
  it("emptying the place removes it", () => {
    expect(storeEditOf(lidl, { ...startValues(lidl), place: "" })).toMatchObject({ place: { from: "Berlin", to: "" } });
  });
});
