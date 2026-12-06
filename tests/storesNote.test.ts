import { describe, expect, it } from "vitest";
import { parseStoresNote, plannerData, storeId } from "../src/storesNote";
import { formatMoney, joinRow, parseKm, parseMoney, parseSource, splitRow } from "../src/storesCells";
import { planShopping } from "../src/shopPlan";

const EN = `# Stores

## Lidl
- Place: Berlin, 10115
- Distance: 1.5 km
- Tip: Plus card at the till

## Aldi
- Distance: 3

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milch | Milbona | 1,09 | 1 l |  |  | 2026-11-20 | receipt |
| Aldi | Milch |  | 0.99 € | 1 l | 26.11.2026 | 2026-12-06 |  | flyer (app) |
| Rewe | Mehl |  | 1.2 | 1 kg |  |  |  | manual |
`;

describe("parseStoresNote", () => {
  const n = parseStoresNote(EN);
  it("reads stores with place, distance and tips; a store only in the price book comes last", () => {
    expect(n.stores.map((s) => [s.name, s.place, s.km, s.inNote, s.other])).toEqual([
      ["Lidl", "Berlin, 10115", 1.5, true, true],
      ["Aldi", undefined, 3, true, false],
      ["Rewe", undefined, undefined, false, false],
    ]);
    expect(n.stores[0].tips).toEqual(["Plus card at the till"]);
  });
  it("does not take the price book heading for a store", () => {
    expect(n.stores.map((s) => s.name)).not.toContain("Prices");
  });
  it("reads rows: dates in both forms, the (app) suffix, the amount, the source", () => {
    const aldi = n.prices[1].row;
    expect(aldi).toEqual({
      item: "milch",
      store: "aldi",
      price: 0.99,
      amount: "1 l",
      from: "2026-11-26",
      until: "2026-12-06",
      source: "flyer",
      appOnly: true,
    });
    expect(n.prices[0].row).toMatchObject({ brand: "Milbona", seen: "2026-11-20", source: "receipt", price: 1.09 });
  });
  it("gives the planner ShopStore with km (none, never 0, when unknown) and PriceRow", () => {
    const d = plannerData(n);
    expect(d.stores).toEqual([
      { id: "lidl", name: "Lidl", km: 1.5 },
      { id: "aldi", name: "Aldi", km: 3 },
      { id: "rewe", name: "Rewe" },
    ]);
    // Lidl 1.09 + 2 x 1.5 km x 0.30 beats the Aldi offer 0.99 + 2 x 3 km x 0.30.
    const plan = planShopping([{ key: "milch", name: "Milch" }], d.stores, d.prices, {
      today: "2026-12-01",
      mode: "atMost",
      settings: { perKm: 0.3 },
    });
    expect(plan.best?.stores.map((s) => s.id)).toEqual(["lidl"]);
    expect(plan.best?.total).toBe(1.99);
  });
  it("reads the German note", () => {
    const de = `## Edeka\n- Ort: Hamburg\n- Entfernung: 0,8 km\n- Tipp: Dienstags Rabatt\n\n| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |\n|---|---|---|---|---|---|---|---|---|\n| Edeka | Tomatensauce | | 1,49 | 500 g | | | 01.12.2026 | Kassenbon |\n`;
    const r = parseStoresNote(de);
    expect(r.stores[0]).toMatchObject({ name: "Edeka", place: "Hamburg", km: 0.8, tips: ["Dienstags Rabatt"] });
    expect(r.prices[0].row).toMatchObject({ price: 1.49, amount: "500 g", seen: "2026-12-01", source: "receipt" });
  });
  it("finds columns by header, in any order, and ignores unknown columns", () => {
    const t = `| Price | Note | Item | Store |\n|---|---|---|---|\n| 2,5 | x | Butter | Penny |\n`;
    expect(parseStoresNote(t).prices[0].row).toMatchObject({ item: "butter", store: "penny", price: 2.5 });
  });
  it("a store zero km away has km 0; an unreadable distance has none", () => {
    const t = "## A\n- Distance: 0\n\n## B\n- Distance: far\n\n## C\n- Distance: -2\n";
    expect(parseStoresNote(t).stores.map((s) => s.km)).toEqual([0, undefined, undefined]);
  });
  it("matches store names folded (case, accents, punctuation)", () => {
    expect(storeId("Müller-Markt!")).toBe(storeId("müller markt"));
    const t = "## Lidl\n- Distance: 1\n\n| Store | Item | Price |\n|---|---|---|\n| LIDL | Milch | 1 |\n";
    const r = parseStoresNote(t);
    expect(r.stores).toHaveLength(1);
    expect(r.prices[0].row?.store).toBe("lidl");
  });
  it("a section with the table and a store line is a store", () => {
    const t = "## Aldi\n- Place: X\n\n| Store | Item | Price |\n|---|---|---|\n| Aldi | Milch | 1 |\n";
    expect(parseStoresNote(t).stores.map((s) => s.name)).toEqual(["Aldi"]);
  });
});

describe("which sections are stores", () => {
  it("takes a section with a Place, Distance or Tip line, one named in the price book, and an empty one; not prose", () => {
    const t = `## Allgemein
Some notes about shopping.

## Lidl
- Tip: Plus card

## Aldi

## Rewe
Rewe is far away, I rarely go.

## Penny
Penny has good bread.

| Store | Item | Price |
|---|---|---|
| Penny | Brot | 1 |
`;
    expect(parseStoresNote(t).stores.map((s) => s.name)).toEqual(["Lidl", "Aldi", "Penny"]);
  });
});

describe("hostile notes", () => {
  it("reads nothing inside code fences", () => {
    const t = "```\n## Fake\n- Distance: 1\n| Store | Item | Price |\n|---|---|---|\n| A | B | 1 |\n```\n";
    const r = parseStoresNote(t);
    expect(r.stores).toEqual([]);
    expect(r.prices).toEqual([]);
  });
  it("a row without a readable price, item or store gives the planner nothing", () => {
    const t =
      "| Store | Item | Price |\n|---|---|---|\n| A | B | free |\n| A |  | 1 |\n|  | B | 1 |\n| A | B | -1 |\n| A | B | Infinity |\n| A | B | 1e3 |\n";
    const r = parseStoresNote(t);
    expect(r.prices).toHaveLength(6);
    expect(plannerData(r).prices).toEqual([]);
  });
  it("an offer whose date cannot be read never becomes a regular price", () => {
    const t = "| Store | Item | Price | From | Until |\n|---|---|---|---|---|\n| A | Milch | 1 | | soon |\n";
    const row = parseStoresNote(t).prices[0].row!;
    const plan = planShopping([{ key: "milch", name: "Milch" }], [{ id: "a", name: "A" }], [row], {
      today: "2026-12-01",
      mode: "atMost",
    });
    expect(row.until).toBe("soon");
    expect(plan.best?.missing.map((m) => m.key)).toEqual(["milch"]);
  });
  it("splits on unescaped pipes only and unescapes a pipe in a cell", () => {
    expect(splitRow("| a\\|b | c |")).toEqual(["a|b", "c"]);
    expect(splitRow(joinRow(["x | y", "z"]))).toEqual(["x | y", "z"]);
    expect(splitRow(joinRow(["a\\|b"]))).toEqual(["a\\|b"]);
  });
  it("numbers", () => {
    expect(parseMoney("1.234,50")).toBe(1234.5);
    expect(parseMoney("€ 1,5")).toBe(1.5);
    expect(parseMoney("1,5,5")).toBeUndefined();
    expect(parseMoney("")).toBeUndefined();
    expect(parseKm("3,5 km")).toBe(3.5);
    expect(parseKm("3 miles")).toBeUndefined();
    expect(formatMoney(1.4, "de")).toBe("1,40");
    expect(parseSource("Flyer (App)")).toEqual({ source: "flyer", appOnly: true });
  });
  it("an empty or headingless note has nothing", () => {
    expect(parseStoresNote("")).toEqual({ stores: [], prices: [] });
  });
});

describe("the lines of a store with fetched prices (ADR 0012)", () => {
  const NOTE = `# Läden

## Aldi
- Kette: aldi-nord
- Prices: [[Preise/Aldi]]
- Place: Köln

## Penny
- Chain: penny
- Market: 1930734 · Köln Eigelstein
- Region: 15A-02-35
- Prices: [[Preise/Penny 1930734]]
- Tip: Tuesday is fresh day
- Chain: another one

## Notes
Just text, no chain.
`;
  it("reads Chain, Market, Region and Prices in either language, as written", () => {
    const [aldi, penny] = parseStoresNote(NOTE).stores;
    expect(aldi).toMatchObject({ name: "Aldi", chain: "aldi-nord", prices: "[[Preise/Aldi]]", place: "Köln" });
    expect(penny).toMatchObject({
      chain: "penny",
      market: "1930734 · Köln Eigelstein",
      region: "15A-02-35",
      prices: "[[Preise/Penny 1930734]]",
      tips: ["Tuesday is fresh day"],
    });
  });
  it("counts them as the plugin's lines, not as text of the user, but a second Chain line is text", () => {
    const [aldi, penny] = parseStoresNote(NOTE).stores;
    expect(aldi.other).toBe(false);
    expect(penny.other).toBe(true); // the tip and the second Chain line
    expect(parseStoresNote("## Aldi\n- Chain: aldi-nord\n").stores[0].other).toBe(false);
  });
  it("reads a chain in the spelling a person writes, and the store is fetchable", () => {
    const text = "## A\n- Chain: Aldi Nord\n\n## B\n- Kette: PENNY\n\n## C\n- Chain: rewe\n";
    expect(parseStoresNote(text).stores.map((s) => s.chain)).toEqual(["Aldi Nord", "PENNY", "rewe"]);
    expect(parseStoresNote(text).stores.every((s) => !s.other)).toBe(true);
    // free text under the label stays the user's
    const free = parseStoresNote("## D\n- Place: Köln\n- Chain: not sure\n").stores[0];
    expect(free.chain).toBeUndefined();
    expect(free.other).toBe(true);
  });
  it("makes a section with only a chain a store, and prose still none", () => {
    expect(parseStoresNote(NOTE).stores.map((s) => s.name)).toEqual(["Aldi", "Penny"]);
  });
});
