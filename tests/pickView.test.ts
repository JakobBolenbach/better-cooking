import { describe, expect, it } from "vitest";
import { pickAddEdit, pickAdded, pickSays, pickStart } from "../src/pickView";
import { EDEKA_PICK, REWE_PICK } from "../src/pickSpec";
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
    expect(pickStart("50667 Köln")).toBe("50667");
    expect(pickStart("Köln")).toBe("");
    expect(pickStart(undefined)).toBe("");
  });
  it("names a message for every search that gave no list, none for found", () => {
    expect(pickSays(EDEKA_PICK, "found")).toBeUndefined();
    for (const s of ["none", "blocked", "changed", "offline", "server", "error", "cancelled"] as const)
      expect(pickSays(EDEKA_PICK, s)).toBeTruthy();
  });
  it("says a server error apart from no connection", () => {
    expect(pickSays(EDEKA_PICK, "server")).toBe("nearFailServer");
    expect(pickSays(EDEKA_PICK, "offline")).toBe("nearFailOffline");
  });
  it("names the left out results: beside a list, or instead of one", () => {
    expect(pickSays(EDEKA_PICK, "found", 2)).toBe("edekaSkippedMany");
    expect(pickSays(EDEKA_PICK, "found", 1)).toBe("edekaSkippedOne");
    expect(pickSays(EDEKA_PICK, "none", 2)).toBe("edekaNoneSkippedMany");
    expect(pickSays(EDEKA_PICK, "none", 1)).toBe("edekaNoneSkippedOne");
    expect(pickSays(EDEKA_PICK, "none", 0)).toBe("edekaNone");
  });
  it("adds the market with the chain, the id, the label and the position as a stop of the note", () => {
    const edit = pickAddEdit(EDEKA_PICK, "# Stores\n", M);
    expect(edit).toMatchObject({
      kind: "addFoundStore",
      chain: "edeka",
      name: "EDEKA Beispielstadt",
      market: { id: "700101", label: M.label, lat: 50.94, lng: 6.96 },
    });
  });
  it("finds a free name when the town's name is taken, and knows a market that is a stop already", () => {
    const text = applyStoresEdit("# Stores\n", pickAddEdit(EDEKA_PICK, "# Stores\n", M), "en");
    expect(pickAdded(EDEKA_PICK, text, M)).toBe(true);
    expect(pickAdded(EDEKA_PICK, text, { ...M, id: "700102" })).toBe(false);
    const second = pickAddEdit(EDEKA_PICK, text, { ...M, id: "700102" });
    expect(second).toMatchObject({ name: "EDEKA Beispielstadt Musterweg 1" });
  });
  it("works for REWE: a typed text without a postcode asks for one, the other messages are the same", () => {
    expect(pickSays(REWE_PICK, "ambiguous")).toBe("reweNeedZip");
    expect(pickSays(REWE_PICK, "none")).toBe("reweNone");
    expect(pickSays(REWE_PICK, "none", 3)).toBe("reweNoneSkippedMany");
    expect(pickSays(REWE_PICK, "found", 1)).toBe("reweSkippedOne");
    expect(pickSays(REWE_PICK, "blocked")).toBe("nearFailBlocked");
  });
  it("adds a REWE market as a stop of the chain rewe, with a name that is free", () => {
    const m: Market = {
      chain: "rewe",
      id: "4300101",
      label: "REWE Markt, Musterweg 2, 50667 Köln",
      name: "REWE Markt",
      town: "Köln",
      zip: "50667",
    };
    const edit = pickAddEdit(REWE_PICK, "# Stores\n", m);
    expect(edit).toMatchObject({ kind: "addFoundStore", chain: "rewe", market: { id: "4300101" } });
    const text = applyStoresEdit("# Stores\n", edit, "en");
    expect(pickAdded(REWE_PICK, text, m)).toBe(true);
    expect(pickAdded(REWE_PICK, text, { ...m, id: "4300102" })).toBe(false);
  });
});
