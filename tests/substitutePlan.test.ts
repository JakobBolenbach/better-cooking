// Substitutes in the plan (#369): a substitute product prices a line only when no real price of the item stands, and the plan marks it.
// Self-written notes and lists.
import { describe, expect, it } from "vitest";
import type { RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";

const TODAY = "2026-12-02";
const regular = (product: string, price: number, amount = "500 g"): RegularRow => ({
  id: product
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .slice(0, 10),
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  page: "",
});
const note = (rows: RegularRow[]): string =>
  formatCatalog(
    {
      header: {
        chain: "aldi-nord",
        fetched: "2026-12-01T10:00",
        week: { from: "2026-11-30", until: "2026-12-06" },
        sources: [],
        misses: [],
      },
      offers: [],
      regular: rows,
    },
    "Aldi",
    "en",
  );
const STORES = (hand: string[] = []) => `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Aldi Nord | Aldi | | | | yes |

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${hand.join("\n")}
`;
const input = (list: string, rows: RegularRow[], hand: string[] = []) =>
  planInput(list, STORES(hand), { catalogs: { "aldi-nord": note(rows) }, today: TODAY });
const fetched = (i: ReturnType<typeof input>) => i.prices.filter((p) => p.source === "retailer page");

describe("fetched rows", () => {
  it("a substitute prices the line and is marked", () => {
    const rows = fetched(input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)]));
    expect(rows.map((r) => [r.product, r.substitute])).toEqual([["Speisequark Magerstufe", true]]);
  });
  it("a real match leaves no substitute row", () => {
    const rows = fetched(
      input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99), regular("Magerquark", 1.19)]),
    );
    expect(rows.map((r) => [r.product, r.substitute])).toEqual([["Magerquark", undefined]]);
  });
  it("a usable hand price of a store of the plan is a real price: the substitute is dropped, the hand price stays", () => {
    const hand = ["| Aldi | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(fetched(i)).toEqual([]);
    expect(i.prices.map((p) => p.price)).toEqual([1.29]);
  });
  it("a substitute never supersedes a newer-seen hand price without a brand", () => {
    const hand = ["| Aldi | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(i.prices.some((p) => p.source === "manual" && p.price === 1.29)).toBe(true);
  });
  it("a hand price of a store outside the plan is no real price here", () => {
    const hand = ["| Rewe | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual |"];
    const rows = fetched(input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand));
    expect(rows.map((r) => r.substitute)).toEqual([true]);
  });
  it("an expired hand offer is no real price", () => {
    const hand = ["| Aldi | Magerquark |  | 0.89 | 500 g | 2026-11-01 | 2026-11-10 | 2026-11-01 | manual |"];
    const rows = fetched(input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand));
    expect(rows.map((r) => r.substitute)).toEqual([true]);
  });
  it("a hand price that cannot price the need (pieces against grams) is no real price", () => {
    const hand = ["| Aldi | Magerquark |  | 1.29 | 1 |  |  | 2026-11-20 | manual |"];
    const rows = fetched(input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand));
    expect(rows.map((r) => r.substitute)).toEqual([true]);
  });
  it("a bare stock is no substitute for a poultry stock", () => {
    expect(fetched(input("- [ ] 400 ml Geflügelfond\n", [regular("Fond", 1.5, "400 ml")]))).toEqual([]);
  });
});

describe("two stores", () => {
  const TWO = `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Aldi Nord | Aldi | | | | yes |
| Globus | Globus | | | | yes |
`;
  const two = (aldi: RegularRow[], globus: RegularRow[]) =>
    planInput("- [ ] 500 g Magerquark\n", TWO, {
      catalogs: { "aldi-nord": note(aldi), globus: note(globus).replace("aldi-nord", "globus") },
      today: TODAY,
    });
  const products = (i: ReturnType<typeof two>) => fetched(i).map((r) => [r.store, r.product, r.substitute]);
  it("a real price in one store drops the substitute of the other", () => {
    const i = two([regular("Magerquark", 1.19)], [regular("Speisequark Magerstufe", 0.99)]);
    expect(products(i).map((r) => r[1])).toEqual(["Magerquark"]);
  });
  it("a real product that cannot price the need in one store does not drop the substitute of the other", () => {
    const i = two([regular("Magerquark", 1.19, "1")], [regular("Speisequark Magerstufe", 0.99)]);
    expect(
      products(i)
        .filter((r) => r[2])
        .map((r) => r[1]),
    ).toEqual(["Speisequark Magerstufe"]);
  });
});

describe("the plan", () => {
  it("marks the line as a substitute with the product", () => {
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)]);
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const line = planView(runPlan(i, req), i, req)?.stores[0].lines[0];
    expect(line).toMatchObject({ product: "Speisequark Magerstufe", substitute: true });
  });
  it("a real product's line is not marked", () => {
    const i = input("- [ ] 500 g Magerquark\n", [regular("Magerquark", 1.19)]);
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    expect(planView(runPlan(i, req), i, req)?.stores[0].lines[0].substitute).toBeUndefined();
  });
});
