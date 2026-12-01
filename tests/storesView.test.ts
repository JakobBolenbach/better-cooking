import { describe, expect, it } from "vitest";
import { blankPrice, entryId, groupPrices } from "../src/storesView";
import { parseStoresNote } from "../src/storesNote";

describe("groupPrices", () => {
  const note = `| Store | Item | Price |
|---|---|---|
| Lidl | Milch | 1,40 |
| Aldi | milch | 1,10 |
| Aldi | Brot | 2 |
| Aldi | Milch | free |
`;
  const g = groupPrices(parseStoresNote(note).prices);
  it("groups by item and puts the groups A to Z", () => {
    expect(g.map((x) => [x.name, x.entries.length])).toEqual([
      ["Brot", 1],
      ["Milch", 3],
    ]);
  });
  it("cheapest usable first, unusable rows last", () => {
    expect(g[1].entries.map((e) => e.fields.price)).toEqual(["1,10", "1,40", "free"]);
  });
  it("gives identical lines different ids", () => {
    const t = parseStoresNote("| Store | Item | Price |\n|---|---|---|\n| A | B | 1 |\n| A | B | 1 |\n").prices;
    expect(new Set(t.map(entryId)).size).toBe(2);
  });
  it("starts a new row with today and the source manual", () => {
    expect(blankPrice("Lidl", "2026-12-01")).toMatchObject({ store: "Lidl", seen: "2026-12-01", source: "manual" });
  });
});
