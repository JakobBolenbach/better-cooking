// The stops the planner sees (#322, ADR 0012 D4 and D15): the table plus legacy store sections, read only, each store once.
import { describe, expect, it } from "vitest";
import { stopKind } from "../src/stops";
import { legacyStop, planStops } from "../src/stopsPlan";
import { parseStoresNote } from "../src/storesNote";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";

const LEGACY = [
  "# Stores",
  "",
  "## Penny Mitte",
  "- Chain: penny",
  "- Market: 1234 · Hauptstr. 1, 10115 Berlin",
  "- Region: 3321",
  "- Prices: [[Prices/Penny Mitte]]",
  "- Tip: cheap",
  "",
  "## Aldi Nord",
  "- Chain: aldi-nord",
  "",
  "## Kaufland Ost",
  "- Chain: kaufland",
  "- Market: ../evil · x",
  "",
  "## Kiosk",
  "- Place: Berlin",
  "",
].join("\n");

describe("legacy sections", () => {
  it("are read as stops of kind (b) with a valid market id and kind (a) without", () => {
    const { stops, invalid } = planStops(LEGACY);
    expect(invalid).toEqual([]);
    expect(stops.map((s) => [s.stop.name, s.source, stopKind(s.stop), s.stop.use, s.stop.chainId])).toEqual([
      ["Penny Mitte", "legacy", "b", "yes", "penny"],
      ["Aldi Nord", "legacy", "a", "auto", "aldi-nord"],
      ["Kaufland Ost", "legacy", "a", "auto", "kaufland"],
    ]);
    expect(stops[0].stop).toMatchObject({ id: "1234", address: "Hauptstr. 1, 10115 Berlin", chain: "penny" });
  });
  it("a store without a chain or market line is no stop, and nothing is written", () => {
    expect(planStops("# Stores\n\n## Kiosk\n- Place: Berlin\n").stops).toEqual([]);
    expect(legacyStop({ id: "x", name: "x", tips: [], inNote: true, other: false })).toBeUndefined();
    const before = LEGACY;
    planStops(before);
    expect(before).toBe(LEGACY);
  });
  it("a store with a market line and no chain line is a stop without chain, its id checked loosely", () => {
    const s = planStops("## Laden\n- Tip: x\n- Market: 77 · x\n").stops;
    expect(s).toHaveLength(1);
    expect(s[0].stop).toMatchObject({ chain: "", id: "77", use: "yes" });
  });
  it("a section that is no store (only a market line, as the Stores page reads it) is no stop", () => {
    expect(planStops("## Laden\n- Market: 77 · x\n").stops).toEqual([]);
  });
  it("a hostile market label is cut to plain text", () => {
    const text = `## A\n- Chain: penny\n- Market: 1234 · # [[x]] ${"y".repeat(300)}\n`;
    expect(planStops(text).stops[0].stop.address.length).toBeLessThanOrEqual(160);
  });
});

describe("table and legacy together", () => {
  const TABLE = `## Branches\n\n${HEAD}| Penny | Penny Mitte | | 52.53000, 13.41000 | 1234 | no |\n| Aldi Nord | Aldi Nord | | | | auto |\n| Lidl | Lidl X | | | DE12345 | ja |\n`;
  it("lists a store once by id: the table wins over a legacy section", () => {
    const r = planStops(`${LEGACY}\n${TABLE}`);
    const names = r.stops.map((s) => `${s.source}:${s.stop.name}`);
    expect(names).toEqual([
      "table:Penny Mitte",
      "table:Aldi Nord",
      "table:Lidl X",
      "legacy:Kaufland Ost", // no id: kept, it is another store
    ]);
    expect(r.stops[0].stop.use).toBe("no");
  });
  it("drops a legacy section without id when the table has the same chain and name without id", () => {
    expect(planStops(`${LEGACY}\n${TABLE}`).stops.filter((s) => s.stop.name === "Aldi Nord")).toHaveLength(1);
  });
  it("lists a store once when two rows or sections share an id", () => {
    const two = `## Branches\n\n${HEAD}| Penny | A | | | 1234 | ja |\n| Penny | B | | | 1234 | ja |\n`;
    expect(planStops(two).stops.map((s) => s.stop.name)).toEqual(["A"]);
    const both = "## A\n- Chain: penny\n- Market: 1234 · x\n\n## B\n- Chain: penny\n- Market: 1234 · y\n";
    expect(planStops(both).stops.map((s) => s.stop.name)).toEqual(["A"]);
  });
  it("keeps the same id of two chains apart", () => {
    const two = `## Branches\n\n${HEAD}| Penny | A | | | 1234 | ja |\n| Aldi Nord | B | | | 1234 | ja |\n`;
    expect(planStops(two).stops).toHaveLength(2);
  });
  it("reports the invalid rows and does not list them", () => {
    const text = `## Branches\n\n${HEAD}| Penny | A | | 1, 1 | 1234 | ja |\n| Penny | B | | | 5678 | ja |\n`;
    const r = planStops(text);
    expect(r.invalid).toEqual([
      { index: 1, raw: "| Penny | A | | 1, 1 | 1234 | ja |", columns: ["coordinates"], key: "penny|1234" },
    ]);
    expect(r.stops.map((s) => s.stop.name)).toEqual(["B"]);
  });
  it("leaves the store list of the page as it was: stops are no stores, legacy sections still are", () => {
    expect(parseStoresNote(`${LEGACY}\n${TABLE}`).stores.map((s) => s.name)).toEqual([
      "Penny Mitte",
      "Aldi Nord",
      "Kaufland Ost",
      "Kiosk",
    ]);
  });
});

describe("hostile chain text in a legacy section", () => {
  it("a chain named like an Object member does not stop the plan", () => {
    const { stops } = planStops("# Stores\n\n## X\n- Chain: constructor\n- Market: 123 · x\n");
    expect(stops.map((s) => s.stop.id)).toEqual(["123"]);
  });
});
