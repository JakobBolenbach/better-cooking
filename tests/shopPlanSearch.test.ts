// The answer of the last store search in the plan (#337, ADR 0012 D8 rule 3), the market hint, the reference price against a real one and in the ranking, the page of
// reference prices alone, and the bound of eight with its tie.
import { describe, expect, it } from "vitest";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { recordSearch, searchesFor, stateOf } from "../src/searchState";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planEmpty, planView } from "../src/shopPlanView";

const TODAY = "2026-12-02";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const front = (place = "50667 Köln", coords = "[50.94, 6.96]") =>
  `---\nplace: ${place}\n${coords ? `place-coordinates: ${coords}\n` : ""}radius: 15\n---\n`;
const note = (rows: string[] = [], prices: string[] = [], pre = front()) =>
  `${pre}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n\n## Prices\n\n${PRICE}${prices.join("\n")}\n`;
const reg = (product: string, price: number, amount: string): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id: product,
  page: "",
});
const cat = (chain: string, name: string, regular: PriceCatalog["regular"] = [], market?: string): string =>
  formatCatalog(
    {
      header: {
        chain,
        format: "chain",
        fetched: "2026-12-01T10:00",
        week: { from: "2026-11-30", until: "2026-12-06" },
        sources: [],
        misses: [],
        ...(market ? { market } : {}),
      },
      offers: [],
      regular,
    },
    name,
    "en",
  );
const LIST = "# List\n\n- [ ] 1 l Milch\n";
const plan = (
  text: string,
  catalogs: Record<string, string>,
  searches?: Record<string, "none" | "failed">,
  list = LIST,
) => planInput(list, text, { catalogs, today: TODAY, ...(searches ? { searches } : {}) });
const names = (i: ReturnType<typeof planInput>) => i.stores.map((s) => s.name);

describe("the stored answer of a search", () => {
  const home = { lat: 50.94, lng: 6.96 };
  const rep = (id: string, status: "found" | "none" | "failed" | "notSearchable", incomplete = false) => ({
    id,
    status,
    incomplete,
  });
  it("is none for a complete empty search, failed for a failed or an incomplete empty one, nothing for a found chain", () => {
    expect(stateOf(rep("penny", "none"))).toBe("none");
    expect(stateOf(rep("kaufland", "none", true))).toBe("failed");
    expect(stateOf(rep("aldi-sued", "failed"))).toBe("failed");
    expect(stateOf(rep("lidl", "found", true))).toBeUndefined();
  });
  it("holds only for the place and radius of the search, and a later search of some chains keeps the others", () => {
    const first = recordSearch(undefined, home, 15, [rep("penny", "none"), rep("aldi-sued", "failed")], TODAY);
    expect(searchesFor(first, home, 15)).toEqual({ penny: "none", "aldi-sued": "failed" });
    expect(searchesFor(first, home, 10)).toEqual({});
    expect(searchesFor(first, { lat: 51, lng: 7 }, 15)).toEqual({});
    expect(searchesFor(first, undefined, 15)).toEqual({});
    const next = recordSearch(first, home, 15, [rep("penny", "found"), rep("lidl", "failed")], TODAY);
    expect(searchesFor(next, home, 15)).toEqual({ "aldi-sued": "failed", lidl: "failed" });
    // another place starts afresh
    const other = recordSearch(first, { lat: 51, lng: 7 }, 15, [rep("lidl", "none")], TODAY);
    expect(searchesFor(other, { lat: 51, lng: 7 }, 15)).toEqual({ lidl: "none" });
  });
  it("reads a value that is not a record as nothing", () => {
    for (const bad of [null, 5, "x", { at: 1 }, { at: "a", day: "d", chains: 3 }])
      expect(searchesFor(bad, home, 15)).toEqual({});
  });
});

describe("rule (3) with a stored answer", () => {
  it("Aldi Süd, a fetched note, no row, no price-book row, Overpass failed: a candidate that is not on the route", () => {
    const i = plan(
      note(),
      { "aldi-sued": cat("aldi-sued", "Aldi Süd", [reg("Vollmilch", 1, "1 l")]) },
      { "aldi-sued": "failed" },
    );
    expect(names(i)).toEqual(["Aldi Süd"]);
    expect(i.stores[0].at).toBeUndefined();
    const r = runPlan(i, { today: TODAY, mode: "atMost" });
    expect(r.offRoute).toEqual(["Aldi Süd"]);
  });
  it("Aldi Süd stays a candidate with no answer at all (best effort), and is dropped only by a complete empty one", () => {
    const c = { "aldi-sued": cat("aldi-sued", "Aldi Süd", [reg("Vollmilch", 1, "1 l")]) };
    expect(names(plan(note(), c))).toEqual(["Aldi Süd"]);
    expect(names(plan(note(), c, { "aldi-sued": "none" }))).toEqual([]);
  });
  it("a chain with a note and no stop is none without an answer", () => {
    const c = { kaufland: cat("kaufland", "Kaufland", [reg("Vollmilch", 1, "1 l")]) };
    expect(names(plan(note(), c))).toEqual([]);
    expect(names(plan(note(), c, { kaufland: "failed" }))).toEqual(["Kaufland"]);
  });
  it("a chain whose rows are all outside the radius stays when its search was incomplete or failed, and goes when it ran completely", () => {
    const rows = ["| Kaufland | Kaufland Weit | x | 53.55000, 10.00000 | DE1234 | auto |"];
    const c = { kaufland: cat("kaufland", "Kaufland", [reg("Vollmilch", 1, "1 l")]) };
    expect(names(plan(note(rows), c))).toEqual([]);
    expect(names(plan(note(rows), c, { kaufland: "none" }))).toEqual([]);
    const kept = plan(note(rows), c, { kaufland: "failed" });
    expect(names(kept)).toEqual(["Kaufland"]);
    expect(kept.stores[0].at).toBeUndefined();
  });
  it("Aldi Nord with a position in Aldi Süd's area and a hand price row: a complete empty search drops it, its fetched rows stay reference prices", () => {
    const south = front("78050 Villingen", "[48.06, 8.46]");
    const rows = note([], ["| Aldi Nord | Milch | | 1,00 | 1 l | | | 2026-12-01 | manual |"], south);
    const c = { "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1.1, "1 l")]) };
    expect(names(plan(rows, c))).toEqual(["Aldi Nord"]);
    const dropped = plan(rows, c, { "aldi-nord": "none" });
    expect(names(dropped)).toEqual([]);
    expect(dropped.reference?.map((s) => s.id)).toEqual(["aldi-nord"]);
  });
  it("a failed search of a chain without a market is a candidate even without prices of its own, so Aldi Süd never drops out silently", () => {
    const i = plan(note(), {}, { "aldi-sued": "failed", penny: "none" });
    expect(names(i)).toEqual(["Aldi Süd"]);
    expect(i.searchFailed).toEqual([]);
  });
  it("a failed search of a chain that needs a market and has no note of its own is named, not a candidate", () => {
    const i = plan(note(), {}, { kaufland: "failed" });
    expect(names(i)).toEqual([]);
    expect(i.searchFailed).toEqual(["Kaufland"]);
    const v = planView(runPlan(i, { today: TODAY, mode: "atMost" }), i, { today: TODAY });
    expect(v?.searchFailed).toEqual(["Kaufland"]);
  });
  it("a chain that the region rule excludes is named with its failed search, and is no candidate", () => {
    const text = note([], [], front("78050 Villingen", ""));
    const i = plan(
      text,
      { "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1, "1 l")]) },
      { "aldi-nord": "failed" },
    );
    expect(names(i)).toEqual([]);
    expect(i.searchFailed).toEqual(["Aldi Nord"]);
  });
});

describe("the market of the prices", () => {
  const rows = [
    "| Penny | Penny Nah | x | 50.94500, 6.96000 | 100001 | auto |",
    "| Penny | Penny Fern | x | 50.99000, 6.96000 | 100002 | auto |",
  ];
  const penny = (market: string) => ({ penny: cat("penny", "Penny", [reg("Vollmilch", 1, "1 l")], market) });
  it("says it when the route goes to another stop than the market of the prices", () => {
    const i = plan(note(rows), penny("100002"));
    expect(i.stores[0].priceMarket).toBe("Penny Fern");
    const v = planView(runPlan(i, { today: TODAY, mode: "atMost" }), i, { today: TODAY });
    expect(v?.stores[0].priceMarket).toBe("Penny Fern");
  });
  it("says nothing when the stop is the price market, or the note names none", () => {
    expect(plan(note(rows), penny("100001")).stores[0].priceMarket).toBeUndefined();
    expect(
      plan(note(rows), { penny: cat("penny", "Penny", [reg("Vollmilch", 1, "1 l")]) }).stores[0].priceMarket,
    ).toBeUndefined();
  });
});

describe("a reference price and a real one", () => {
  const LIST2 = "# List\n\n- [ ] 1 l Milch\n- [ ] 6 Eier\n- [ ] 500 g Mehl\n";
  const book = (rows: string[]) =>
    `# Stores\n\n## Shop A\n- Distance: 1 km\n\n## Shop B\n- Distance: 1 km\n\n## Prices\n\n${PRICE}${rows.join("\n")}\n`;
  const row = (store: string, item: string, price: string, amount: string) =>
    `| ${store} | ${item} | | ${price} | ${amount} | | | 2026-12-01 | manual |`;
  const aldi = { "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Weizenmehl", 0.89, "1 kg")]) };
  it("the real price at a candidate outside the plan wins: the item stays listed with it and gets no estimate", () => {
    const text = book([
      row("Shop A", "Milch", "1,00", "1 l"),
      row("Shop A", "Eier", "2,00", "6"),
      row("Shop B", "Mehl", "1,29", "1 kg"),
    ]);
    const i = planInput(LIST2, text, { catalogs: aldi, today: TODAY });
    const req = { today: TODAY, mode: "atMost" as const, settings: { maxStores: 1 } };
    const v = planView(runPlan(i, req), i, req)!;
    expect(v.stores.map((s) => s.name)).toEqual(["Shop A"]);
    expect(v.missing).toEqual([{ name: "Mehl", index: 2, usual: 1.29, elsewhere: { store: "Shop B", price: 1.29 } }]);
    expect(v.reference).toBeNull();
  });
  it("counts as the stand-in of a missing item in the ranking, none without it (no flat 2 EUR); coverage is not changed", () => {
    const text = book([row("Shop A", "Milch", "1,00", "1 l"), row("Shop A", "Eier", "2,00", "6")]);
    const without = planInput(LIST2, text, { catalogs: {}, today: TODAY });
    const withRef = planInput(LIST2, text, { catalogs: aldi, today: TODAY });
    const a = runPlan(without, { today: TODAY, mode: "atMost" }).best!;
    const b = runPlan(withRef, { today: TODAY, mode: "atMost" }).best!;
    expect(a.ranking).toBe(a.total);
    expect(b.ranking).toBe(Math.round((a.total + 0.89) * 100) / 100);
    expect(b.missing.map((m) => m.key)).toEqual(a.missing.map((m) => m.key));
    expect(b.total).toBe(a.total);
  });
});

describe("a plan of reference prices alone", () => {
  const aldi = { "aldi-nord": cat("aldi-nord", "Aldi Nord", [reg("Vollmilch", 1.15, "1 l")]) };
  it("is shown, not the empty state, with the missing minimum input as a hint", () => {
    const i = planInput(LIST, "# Stores\n", { catalogs: aldi, today: TODAY });
    expect(planEmpty(i)).toBeNull();
    const v = planView(runPlan(i, { today: TODAY, mode: "atMost" }), i, { today: TODAY });
    expect(v?.reference?.items).toHaveLength(1);
    expect(v?.reference?.items.map((r) => r.line.price).reduce((t, p) => t + p, 0)).toBeCloseTo(1.15, 2);
    expect(v?.missing).toEqual([]);
  });
  it("is the empty state without any reference row or without items", () => {
    expect(planEmpty(planInput(LIST, "# Stores\n", { catalogs: {}, today: TODAY }))).toBe("noStores");
    expect(planEmpty(planInput("# List\n", "# Stores\n", { catalogs: aldi, today: TODAY }))).toBe("noStores");
  });
});

describe("no bound of candidates", () => {
  it("keeps the cheaper of equal coverage, not the earlier in the table", () => {
    const stores = Array.from({ length: 10 }, (_, i) => `## S${i + 1}\n- Distance: 1 km\n`).join("\n");
    const rows = Array.from(
      { length: 10 },
      (_, i) =>
        `| S${i + 1} | Milch | | ${(2 - i * 0.1).toFixed(2).replace(".", ",")} | 1 l | | | 2026-12-01 | manual |`,
    );
    const i = planInput(LIST, `# Stores\n\n${stores}\n## Prices\n\n${PRICE}${rows.join("\n")}\n`, {
      catalogs: {},
      today: TODAY,
    });
    const r = runPlan(i, { today: TODAY, mode: "atMost" });
    expect(r.candidates).toBe(10);
    expect(r.best?.stores.map((s) => s.name)).toEqual(["S10"]);
  });
});
