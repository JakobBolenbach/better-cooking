import { describe, expect, it } from "vitest";
import { edekaAddEdit, edekaAdded, edekaSays, edekaStart } from "../src/edekaView";
import type { Market } from "../src/chains/types";
import { applyStoresEdit } from "../src/storesEdit";

const M: Market = {
  chain: "edeka",
  id: "700101",
  label: "EDEKA Beispiel, Musterweg 1, 50667 Beispielstadt",
  name: "EDEKA Beispiel",
  street: "Musterweg 1",
  zip: "50667",
  town: "Beispielstadt",
  lat: 50.94,
  lon: 6.96,
};

describe("EDEKA view", () => {
  it("starts with the postcode of the place the user gave, else empty", () => {
    expect(edekaStart("50667 Köln")).toBe("50667");
    expect(edekaStart("Köln")).toBe("");
    expect(edekaStart(undefined)).toBe("");
  });
  it("names a message for every search that gave no list, none for found", () => {
    expect(edekaSays("found")).toBeUndefined();
    for (const s of ["none", "blocked", "changed", "offline", "error", "cancelled"] as const)
      expect(edekaSays(s)).toBeTruthy();
  });
  it("names the left out results: beside a list, or instead of one", () => {
    expect(edekaSays("found", 2)).toBe("edekaSkippedMany");
    expect(edekaSays("found", 1)).toBe("edekaSkippedOne");
    expect(edekaSays("none", 2)).toBe("edekaNoneSkippedMany");
    expect(edekaSays("none", 1)).toBe("edekaNoneSkippedOne");
    expect(edekaSays("none", 0)).toBe("edekaNone");
  });
  it("adds the market with the chain, the id, the label and the position as a stop of the note", () => {
    const edit = edekaAddEdit("# Stores\n", M);
    expect(edit).toMatchObject({
      kind: "addFoundStore",
      chain: "edeka",
      name: "EDEKA Beispielstadt",
      market: { id: "700101", label: M.label, lat: 50.94, lng: 6.96 },
    });
  });
  it("finds a free name when the town's name is taken, and knows a market that is a stop already", () => {
    const text = applyStoresEdit("# Stores\n", edekaAddEdit("# Stores\n", M), "en");
    expect(edekaAdded(text, M)).toBe(true);
    expect(edekaAdded(text, { ...M, id: "700102" })).toBe(false);
    const second = edekaAddEdit(text, { ...M, id: "700102" });
    expect(second).toMatchObject({ name: "EDEKA Beispielstadt Musterweg 1" });
  });
});
