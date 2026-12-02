// The plan's inputs keyed by chain (#327, ADR 0012 D8): one candidate per chain, hand prices and choices of a stop or a legacy store read as the
// chain's, the fetched note of the chain, supersede per chain, hand-only stores as they are, and the distance of the nearest used stop.
import { describe, expect, it } from "vitest";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";

const FRONT = "---\nplace: Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const PRICE =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const STORES = (extra = "", rows: string[] = []) =>
  `${FRONT}# Stores\n\n## Corner shop\n- Distance: 1 km\n\n## Branches\n\n${HEAD}| Penny | Penny Köln | x | 50.95000, 6.96000 | 100001 | auto |\n| Penny | Penny Nah | x | 50.941, 6.961 | 100002 | auto |\n| Kaufland | Kaufland Weit | x | 53.55, 10.0 | DE1234 | auto |\n${extra}\n## Prices\n\n${PRICE}${rows.join("\n")}\n`;
const cat = (rows: PriceCatalog["regular"]): string =>
  formatCatalog(
    {
      header: {
        chain: "penny",
        format: "chain",
        fetched: "2026-12-01T10:00",
        week: { from: "2026-11-30", until: "2026-12-06" },
        sources: [],
        misses: [],
      },
      offers: [],
      regular: rows,
    },
    "Penny",
    "en",
  );
const milk = (price: number, seen = "2026-12-01") => ({
  product: "Vollmilch",
  brand: "",
  price,
  amount: "1 l",
  unitPrice: "",
  seen,
  kind: "regular" as const,
  id: "m1",
  page: "",
});
const NOTES = (text: string) => ({ catalogs: { penny: text }, today: "2026-12-02" });
const LIST = "# List\n\n- [ ] 1 l Milch\n";

describe("the planner's stores", () => {
  it("one candidate per chain, named by the chain, the stops of the chain are not stores of their own; a local shop stays", () => {
    const i = planInput(LIST, STORES());
    expect(i.stores.map((s) => s.name)).toEqual(["Corner shop", "Penny"]);
    expect(i.stores.map((s) => s.id)).toEqual(["corner shop", "penny"]);
  });
  it("the chain's distance is the nearest used stop's straight line times 1.3, one way, in km; a stop outside the radius is no stop", () => {
    const km = planInput(LIST, STORES()).stores.find((s) => s.id === "penny")?.km;
    // Penny Nah is about 0.15 km from the place
    expect(km).toBeGreaterThan(0);
    expect(km).toBeLessThan(0.5);
    expect(planInput(LIST, STORES()).stores.some((s) => s.name === "Kaufland")).toBe(false);
  });
  it("a hand `- Distance:` line of a legacy section of the chain wins over the stops", () => {
    const beta = STORES().replace(
      "## Corner shop",
      "## Penny Alt\n- Chain: penny\n- Market: 100009 · y\n- Distance: 7 km\n\n## Corner shop",
    );
    expect(planInput(LIST, beta).stores.find((s) => s.id === "penny")?.km).toBe(7);
  });
  it("a chain whose stops are all `no` is no candidate and its prices are inert", () => {
    const off = STORES()
      .replace(/\| auto \|\n\| Penny/, "| no |\n| Penny")
      .replace("| 100002 | auto |", "| 100002 | no |");
    const i = planInput(LIST, off, NOTES(cat([milk(1)])));
    expect(i.stores.map((s) => s.name)).toEqual(["Corner shop"]);
    expect(i.prices.filter((p) => p.store === "penny")).toEqual([]);
  });
});

describe("prices and choices", () => {
  it("a hand price whose Store cell names a stop is read as the chain's, and a fetched regular price supersedes it per chain", () => {
    const hand = "| Penny Köln | Milch |  | 2.00 | 1 l |  |  | 2026-11-20 | manual |";
    const i = planInput(LIST, STORES("", [hand]), NOTES(cat([milk(0.95)])));
    const rows = i.prices.filter((p) => p.item === "milch");
    expect(rows.map((r) => [r.store, r.price, r.source])).toEqual([["penny", 0.95, "retailer page"]]);
  });
  it("without a note the hand price of the stop prices the chain's candidate", () => {
    const hand = "| Penny Köln | Milch |  | 2.00 | 1 l |  |  | 2026-11-20 | manual |";
    const i = planInput(LIST, STORES("", [hand]));
    expect(i.prices.map((r) => [r.store, r.price])).toEqual([["penny", 2]]);
    const plan = runPlan(i, { today: "2026-12-02", mode: "atMost", settings: { perStoreCost: 0 } });
    expect(plan.best?.stores.map((s) => s.name)).toEqual(["Penny"]);
  });
  it("hand prices of two stops of one chain are one pool: the cheapest usable one wins", () => {
    const rows = [
      "| Penny Köln | Milch |  | 2.00 | 1 l |  |  | 2026-11-20 | manual |",
      "| Penny Nah | Milch |  | 1.50 | 1 l |  |  | 2026-11-21 | manual |",
    ];
    const i = planInput(LIST, STORES("", rows));
    const plan = runPlan(i, { today: "2026-12-02", mode: "atMost", settings: { perStoreCost: 0 } });
    expect(plan.best?.stores[0].items.map((l) => l.price)).toEqual([1.5]);
  });
  it("a local shop's price stays the shop's", () => {
    const hand = "| Corner shop | Milch |  | 1.20 | 1 l |  |  | 2026-11-20 | manual |";
    const i = planInput(LIST, STORES("", [hand]), NOTES(cat([milk(0.95)])));
    expect(i.prices.map((r) => [r.store, r.price]).sort()).toEqual(
      [
        ["corner shop", 1.2],
        ["penny", 0.95],
      ].sort(),
    );
  });
  it("a product choice naming a stop is read as the chain's, and the note says what it said", () => {
    const choices =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Penny Köln | Vollmilch | no |\n";
    const text = STORES(choices);
    const i = planInput(LIST, text, NOTES(cat([milk(0.95)])));
    expect(i.choices.map((c) => c.store)).toEqual(["Penny"]);
    // "Not this product" at the chain: no usable row from the note
    expect(i.prices.filter((p) => p.store === "penny" && p.product === "Vollmilch")).toEqual([]);
    expect(text).toContain("| Milch | Penny Köln | Vollmilch | no |");
  });
  it("a damaged chain note is named as the chain's", () => {
    const i = planInput(LIST, STORES(), NOTES(cat([milk(1)]).replace("regular: 1", "regular: 9")));
    expect(i.fetched).toEqual({ penny: { state: "damaged" } });
  });
});
