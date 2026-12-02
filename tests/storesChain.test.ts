// The owned lines of a store section (#238, ADR 0012, #327): the store form writes place and distance only. The chain, market, region and
// prices-link lines of a section of the beta are read until the migration and never written or changed by the form.
import { describe, expect, it } from "vitest";
import { applyStoresEdit } from "../src/storesEdit";
import { parseStoresNote } from "../src/storesNote";

const BETA =
  "# Stores\n\n## Penny Köln\n- Chain: penny\n- Market: 1930734 · Köln Eigelstein\n- Region: 3321\n- Prices: [[Prices/Penny Köln]]\n- Tip: card\n";

describe("a section of the beta", () => {
  it("is read with its chain, market, region and link", () => {
    expect(parseStoresNote(BETA).stores[0]).toMatchObject({
      chain: "penny",
      market: "1930734 · Köln Eigelstein",
      region: "3321",
      prices: "[[Prices/Penny Köln]]",
    });
  });
  it("keeps those lines byte for byte when the form saves the place, the new line coming first", () => {
    const text = applyStoresEdit(
      BETA,
      { kind: "saveStore", name: "Penny Köln", was: "Penny Köln", place: { from: "", to: "Köln" } },
      "en",
    );
    expect(text).toContain("## Penny Köln\n- Place: Köln\n- Chain: penny\n- Market: 1930734 · Köln Eigelstein\n");
    expect(text).toContain("- Prices: [[Prices/Penny Köln]]\n- Tip: card\n");
  });
  it("does not point the link at a note when the store is renamed (the notes are per chain now)", () => {
    const text = applyStoresEdit(BETA, { kind: "saveStore", name: "Penny Mitte", was: "Penny Köln" }, "en");
    expect(text).toContain("## Penny Mitte\n");
    expect(text).toContain("- Prices: [[Prices/Penny Köln]]");
  });
  it("is not written with a chain when a new store is added", () => {
    const text = applyStoresEdit("# Stores\n", { kind: "saveStore", name: "Penny" }, "en");
    expect(text).toContain("## Penny");
    expect(text).not.toMatch(/Chain|Prices/);
  });
});
