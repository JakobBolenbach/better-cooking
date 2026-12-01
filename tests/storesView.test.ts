import { describe, expect, it } from "vitest";
import { blankPrice, entryId, formatEuro, groupPrices } from "../src/storesView";
import { parseStoresNote } from "../src/storesNote";

describe("groupPrices", () => {
  const note = `| Store | Item | Price |
|---|---|---|
| Lidl | Milch | 1,40 |
| Aldi | milch | 1,10 |
| Aldi | Brot | 2 |
| Aldi | Milch | free |
`;
  const g = groupPrices(parseStoresNote(note).prices, "2026-12-01");
  it("groups by item and puts the groups A to Z", () => {
    expect(g.map((x) => [x.name, x.entries.length])).toEqual([
      ["Brot", 1],
      ["Milch", 3],
    ]);
  });
  it("cheapest usable first, unusable rows last", () => {
    expect(g[1].entries.map((e) => e.fields.price)).toEqual(["1,10", "1,40", "free"]);
  });
  it("ranks by price per unit and puts offers that ended after the valid ones", () => {
    const t = `| Store | Item | Price | Amount | From | Until |
|---|---|---|---|---|---|
| A | Mehl | 1,00 | 500 g | | |
| B | Mehl | 1,80 | 1 kg | | |
| C | Mehl | 0,50 | 1 kg | 2026-11-01 | 2026-11-10 |
| D | Mehl | 2,40 | per kg | | |
`;
    const [flour] = groupPrices(parseStoresNote(t).prices, "2026-12-01");
    expect(flour.entries.map((e) => e.fields.store)).toEqual(["B", "A", "D", "C"]);
  });
  it("keeps prices per kg, per piece and without an amount apart instead of comparing them", () => {
    const t = `| Store | Item | Price | Amount |
|---|---|---|---|
| A | Eier | 0,30 |  |
| B | Eier | 2,50 | 10 |
| C | Eier | 1,20 | 6 |
| D | Eier | 2,00 | 1 kg |
`;
    const [eggs] = groupPrices(parseStoresNote(t).prices, "2026-12-01");
    expect(eggs.entries.map((e) => e.fields.store)).toEqual(["D", "C", "B", "A"]);
  });
  it("writes money and dates for the interface language", () => {
    expect(formatEuro(1.19, "de-DE")).toBe("1,19\u00a0€");
    expect(formatEuro(1.19, "en-GB")).toBe("€1.19");
  });
  it("gives identical lines different ids", () => {
    const t = parseStoresNote("| Store | Item | Price |\n|---|---|---|\n| A | B | 1 |\n| A | B | 1 |\n").prices;
    expect(new Set(t.map(entryId)).size).toBe(2);
  });
  it("starts a new row with today and the source manual", () => {
    expect(blankPrice("Lidl", "2026-12-01")).toMatchObject({ store: "Lidl", seen: "2026-12-01", source: "manual" });
  });
});
