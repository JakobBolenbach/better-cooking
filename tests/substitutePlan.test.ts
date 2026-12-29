// Substitutes in the plan (#369): a substitute product prices a line only when no real price of the item stands, and the plan marks it.
// Self-written notes and lists.
import { describe, expect, it } from "vitest";
import type { RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { planInput, runPlan } from "../src/shopPlanItems";
import { resolveSettings, usablePrices, type PriceRow } from "../src/shopPrices";
import { estimatedIn } from "../src/shopVariants";
import { planView } from "../src/shopPlanView";
import type { ShopSettings } from "../src/shopPrices";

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
type Input = ReturnType<typeof input>;
/** What the plan buys where: [store, product, price, substitute] per line, over the stores the request names. */
const lines = (i: Input, chosen?: string[], settings: Partial<ShopSettings> = {}) => {
  const req = {
    today: TODAY,
    mode: chosen ? ("chosen" as const) : ("atMost" as const),
    ...(chosen ? { chosen } : {}),
    settings: { perStoreCost: 0, ...settings },
  };
  const view = planView(runPlan(i, req), i, req);
  return (view?.stores ?? []).flatMap((st) => st.lines.map((l) => [st.name, l.product ?? "", l.price, l.substitute]));
};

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
  it("a usable hand price of a store of the plan is a real price: the substitute does not price the line, the hand price does", () => {
    const hand = ["| Aldi | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(lines(i)).toEqual([["Aldi Nord", "", 1.29, undefined]]);
  });
  it("a substitute never supersedes a newer-seen hand price without a brand", () => {
    const hand = ["| Aldi | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(i.prices.some((p) => p.source === "manual" && p.price === 1.29)).toBe(true);
  });
  it("a hand price of a store with no chain (a market) is a real price of the plan: the substitute does not price the line", () => {
    const hand = ["| Wochenmarkt | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(lines(i).map((l) => l[3])).toEqual([undefined]);
    expect(lines(i, ["wochenmarkt"])).toEqual([["Wochenmarkt", "", 1.29, undefined]]);
  });
  it("an app-only hand price is no real price while app prices are off; with them on it is", () => {
    const hand = ["| Wochenmarkt | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual (app) |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(lines(i, undefined, { includeAppOnly: false })).toEqual([
      ["Aldi Nord", "Speisequark Magerstufe", 0.99, true],
    ]);
    expect(lines(i, undefined, { includeAppOnly: true }).map((l) => l[3])).toEqual([undefined]);
  });
  it("an expired hand offer is no real price", () => {
    const hand = ["| Aldi | Magerquark |  | 0.89 | 500 g | 2026-11-01 | 2026-11-10 | 2026-11-01 | manual |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(lines(i)).toEqual([["Aldi Nord", "Speisequark Magerstufe", 0.99, true]]);
  });
  it("a hand price that cannot price the need (pieces against grams) is no real price", () => {
    const hand = ["| Aldi | Magerquark |  | 1.29 | 1 |  |  | 2026-11-20 | manual |"];
    const i = input("- [ ] 500 g Magerquark\n", [regular("Speisequark Magerstufe", 0.99)], hand);
    expect(lines(i)).toEqual([["Aldi Nord", "Speisequark Magerstufe", 0.99, true]]);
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
  const two = (aldi: RegularRow[], globus: RegularRow[], hand = "") =>
    planInput("- [ ] 500 g Magerquark\n", TWO + hand, {
      catalogs: { "aldi-nord": note(aldi), globus: note(globus).replace("aldi-nord", "globus") },
      today: TODAY,
    });
  const ids = (i: ReturnType<typeof two>) => i.stores.map((s) => s.id);
  it("a real price in one store drops the substitute of the other", () => {
    const i = two([regular("Magerquark", 1.19)], [regular("Speisequark Magerstufe", 0.99)]);
    expect(lines(i).map((l) => [l[1], l[3]])).toEqual([["Magerquark", undefined]]);
  });
  it("a real product that cannot price the need in one store does not drop the substitute of the other", () => {
    const i = two([regular("Magerquark", 1.19, "1")], [regular("Speisequark Magerstufe", 0.99)]);
    expect(lines(i).map((l) => [l[1], l[3]])).toEqual([["Speisequark Magerstufe", true]]);
  });
  it("mode chosen: a real price of a store that is not chosen does not drop the substitute of a chosen one", () => {
    const i = two([regular("Magerquark", 1.19)], [regular("Speisequark Magerstufe", 0.99)]);
    const globus = ids(i).find((id) => id.startsWith("globus")) as string;
    expect(lines(i, [globus]).map((l) => [l[1], l[3]])).toEqual([["Speisequark Magerstufe", true]]);
    expect(lines(i, ids(i)).map((l) => l[3])).toEqual([undefined]);
  });
});

describe("a substitute is never the best price elsewhere", () => {
  const THREE = `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Aldi Nord | Aldi | | | | yes |
| Globus | Globus | | | | yes |
| Lidl | Lidl | | | | yes |
`;
  const three = (list: string, aldi: RegularRow[], globus: RegularRow[], lidl: RegularRow[], hand = "") =>
    planInput(list, THREE + hand, {
      catalogs: {
        "aldi-nord": note(aldi),
        globus: note(globus).replace("aldi-nord", "globus"),
        lidl: note(lidl).replace("aldi-nord", "lidl"),
      },
      today: TODAY,
    });
  const idOf = (i: ReturnType<typeof three>, start: string) =>
    i.stores.find((s) => s.id.startsWith(start))?.id as string;
  const view = (i: ReturnType<typeof three>, chosen: string[], perStoreCost = 0) => {
    const req = { today: TODAY, mode: "chosen" as const, chosen, settings: { perStoreCost } };
    return planView(runPlan(i, req), i, req);
  };
  const MQ = "- [ ] 500 g Magerquark\n";
  it("a store outside the choice with only a substitute is not the cheapest elsewhere when another store has a real price", () => {
    const i = three(MQ, [regular("Speisequark Magerstufe", 0.49)], [regular("Magerquark", 0.99)], []);
    const v = view(i, [idOf(i, "lidl")]);
    // Lidl, chosen with nothing to buy, is no store the plan visits, so the plan is not one of a full-range chain (P4 of 07.12.2026): the item is not in this plan.
    expect(v?.missing).toEqual([
      { name: "Magerquark", index: 0, usual: 0.99, elsewhere: { store: "Globus", price: 0.99 } },
    ]);
  });
  it("an item with only a substitute row outside the choice is missing without a reason about units or dates: the substitute is no existing price", () => {
    const i = planInput(MQ, THREE, {
      catalogs: { "aldi-nord": note([regular("Speisequark Magerstufe", 0.49)]) },
      today: TODAY,
      withoutReference: true,
    });
    expect(i.prices.some((p) => p.substitute)).toBe(true);
    const v = view(i, [idOf(i, "lidl")]);
    // the item has a price (the estimate of the store outside the choice, counted in the number): it names it instead of "no price yet", and counts as priced
    expect(v?.missing).toEqual([{ name: "Magerquark", index: 0, substitute: { store: "Aldi Nord", price: 0.49 } }]);
    expect(v?.sources?.unpriced ?? 0).toBe(0);
  });
  it("a store outside the choice with only a substitute is not named as the cheapest elsewhere at all", () => {
    const i = three(MQ, [regular("Speisequark Magerstufe", 0.49)], [], []);
    const v = view(i, [idOf(i, "lidl")]);
    expect(v?.missing.some((x) => x.elsewhere)).toBe(false);
  });
  it("the item with only a substitute in a store outside the plan is listed with that store and price as an estimate, not as a price elsewhere", () => {
    const i = three(MQ, [regular("Speisequark Magerstufe", 0.49)], [], []);
    const v = view(i, [idOf(i, "lidl")]);
    expect(v?.missing).toEqual([{ name: "Magerquark", index: 0, substitute: { store: "Aldi Nord", price: 0.49 } }]);
    expect(v?.reference).toBeNull();
    expect([v?.estimated, v?.shown]).toEqual([0.49, 0.49]);
  });
  it("shows the estimate that is counted: a substitute in the store Z beats the reference price of another chain, and the reference section does not show a second number", () => {
    // Lidl has the substitute for 0,49, Aldi (a reference chain too) one for 0,79; the plan has Globus only, which sells nothing of it
    const i = three(
      MQ + "- [ ] 250 g Butter\n",
      [regular("Speisequark Magerstufe", 0.79)],
      [regular("Butter", 1.99, "250 g")],
      [regular("Speisequark Magerstufe", 0.49)],
    );
    const v = view(i, [idOf(i, "globus")]);
    expect(v?.missing).toEqual([{ name: "Magerquark", index: 0, substitute: { store: "Lidl", price: 0.49 } }]);
    expect(v?.reference).toBeNull();
    expect(v?.estimated).toBe(0.49);
    expect(v?.shown).toBe(2.48);
    expect(v?.sources?.unpriced ?? 0).toBe(0);
  });
  it("inside one store a real hand price beats the cheaper substitute row of the catalog", () => {
    const hand = ["| Aldi | Magerquark |  | 1.29 | 500 g |  |  | 2026-11-20 | manual |"];
    const i = three(
      MQ,
      [regular("Speisequark Magerstufe", 0.49)],
      [],
      [],
      "\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n" +
        hand.join("\n"),
    );
    const v = view(i, [idOf(i, "aldi")]);
    expect(v?.stores[0].lines.map((l) => [l.price, l.substitute])).toEqual([[1.29, undefined]]);
  });
  it("a chosen store keeps its substitute while no chosen store has a real price", () => {
    const i = three(MQ, [regular("Speisequark Magerstufe", 0.49)], [regular("Magerquark", 0.99)], []);
    const v = view(i, [idOf(i, "aldi")]);
    expect(v?.stores[0].lines.map((l) => [l.price, l.substitute])).toEqual([[0.49, true]]);
  });
  it("a detour hint does not name a store that has the item only as a substitute", () => {
    const list = MQ + "- [ ] 250 g Butter\n";
    const butter = regular("Butter", 1.99, "250 g");
    const i = three(
      list,
      [regular("Speisequark Magerstufe", 0.49)],
      [butter],
      [regular("Speisequark Magerstufe", 0.59)],
    );
    const v = view(i, [idOf(i, "aldi"), idOf(i, "globus")], 5);
    expect(v?.hints.length).toBeGreaterThan(0);
    expect(v?.hints.every((h) => h.alsoAt === undefined)).toBe(true);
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

describe("a light line (#363)", () => {
  it("a full-fat product prices it and the plan marks the line as an estimate", () => {
    expect(lines(input("- [ ] 200 g Light Feta\n", [regular("Feta", 1.99, "200 g")]))).toEqual([
      ["Aldi Nord", "Feta", 1.99, true],
    ]);
  });
  it("a light product wins over the cheaper full-fat one, unmarked", () => {
    const rows = [regular("Feta", 1.49, "200 g"), regular("Feta light", 1.99, "200 g")];
    expect(lines(input("- [ ] 200 g Light Feta\n", rows))).toEqual([["Aldi Nord", "Feta light", 1.99, undefined]]);
  });
  it("the estimate is counted in the total apart as geschätzt", () => {
    const i = input("- [ ] 200 g Light Feta\n", [regular("Feta", 1.99, "200 g")]);
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const best = runPlan(i, req).best;
    expect(best && estimatedIn(best)).toBe(1.99);
  });
});

describe("what is a real price (usablePrices)", () => {
  const herb = { key: "basilikum", amount: 20, unit: "g" };
  const sub: PriceRow = { item: "basilikum", store: "b", price: 0.8, amount: "30 g", substitute: true };
  const at = (rows: PriceRow[], scope?: string[]) =>
    [...usablePrices(herb, rows, resolveSettings({}), TODAY, scope ? new Set(scope) : undefined)].map(([store, p]) => [
      store,
      p.row.substitute === true,
    ]);
  it("a pot of unknown size is a real price (the amount cannot be checked, but it is a real product): it drops the substitute", () => {
    const pot: PriceRow = { item: "basilikum", store: "a", price: 1.5, amount: "1 Topf" };
    expect(at([pot, sub])).toEqual([["a", false]]);
  });
  it("without a real price the substitute stands; a statt price or an ai-no row is no real price", () => {
    const earlier: PriceRow = { item: "basilikum", store: "a", price: 1.5, amount: "30 g", earlier: true };
    expect(at([sub])).toEqual([["b", true]]);
    expect(at([earlier, sub])).toContainEqual(["b", true]);
  });
});
