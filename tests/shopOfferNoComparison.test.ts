import { describe, expect, it } from "vitest";
import { planShopping } from "../src/shopPlan";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import type { PlanRequest, PriceRow, ShopItem, ShopStore } from "../src/shopPlan";
import { pickVariant, planBetter, variantList } from "../src/shopVariants";

// ADR 0016, choice 4 and A9: an offer that has no comparison price (no regular price anywhere, no estimate) takes no part in choosing the stores. It is not in the coverage
// and not in the number the stores are chosen by; after the stores are chosen it is added at its offer price where a store of the plan has it. Fixed data, no clock.
const TODAY = "2026-12-01";
const item = (key: string): ShopItem => ({ key, name: key });
const store = (id: string): ShopStore => ({ id, name: id.toUpperCase() });
const price = (itemKey: string, s: string, p: number, extra: Partial<PriceRow> = {}): PriceRow => ({
  item: itemKey,
  store: s,
  price: p,
  ...extra,
});
const offer = (itemKey: string, s: string, p: number): PriceRow =>
  price(itemKey, s, p, { from: "2026-11-30", until: "2026-12-06" });
// No minimum saving per extra store (P1 of 07.12.2026): these tests are about which store buys what.
const req = (extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  ...extra,
  settings: { minSaving: 0, ...extra.settings },
});
const stores = [store("a"), store("b")];

describe("an offer without a comparison price", () => {
  const items = [item("x"), item("y")];
  // x costs the same in both stores; y is on offer in b only and has no regular price anywhere.
  const rows = [price("x", "a", 1), price("x", "b", 1), offer("y", "b", 0.5)];

  it("does not put the store that has it first (the test point of ADR 0016)", () => {
    const r = planShopping(items, stores, rows, req());
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(r.best?.missing).toMatchObject([{ key: "y", store: "B", price: 0.5, noComparison: true }]);
    const v = variantList(r.byStoreCount);
    expect(pickVariant(v)?.plan.stores.map((s) => s.id)).toEqual(["a"]);
  });

  it("is not counted as covered: a variant without it does not show a lower coverage", () => {
    const r = planShopping(items, stores, rows, req());
    const [one, two] = r.byStoreCount;
    expect(one?.missing.filter((m) => !m.noComparison)).toEqual([]);
    expect(two).toBeNull();
    const asBought = { ...(one as NonNullable<typeof one>), missing: [] };
    expect(planBetter(asBought, one)).toBe(false);
  });

  it("counts at its offer price in every variant, so none looks cheaper by lacking it", () => {
    const r = planShopping(items, stores, rows, req());
    expect(r.best?.ranking).toBe(1.5);
    const b = planShopping(items, stores, rows, req({ mode: "chosen", chosen: ["b"] }));
    expect(b.best?.ranking).toBe(1.5);
  });

  it("is bought after the stores are chosen when a store of the plan has the offer", () => {
    const more = [item("x"), item("w"), item("y")];
    const p = [price("x", "a", 1), price("x", "b", 0.8), price("w", "a", 1), price("w", "b", 1.5), offer("y", "b", 1)];
    const r = planShopping(more, stores, p, req());
    expect(r.best?.stores.map((s) => s.id).sort()).toEqual(["a", "b"]);
    const bought = r.best?.stores.find((s) => s.id === "b")?.items.map((l) => l.key);
    expect(bought).toContain("y");
    expect(r.best?.stores.flatMap((s) => s.items).find((l) => l.key === "y")).toMatchObject({
      offer: true,
      noComparison: true,
    });
    expect(r.best?.missing).toEqual([]);
  });

  it("is bought in a store the user chose, even when it is the only thing there", () => {
    const r = planShopping(items, stores, rows, req({ mode: "chosen", chosen: ["a", "b"] }));
    expect(r.best?.stores.find((s) => s.id === "b")).toMatchObject({ nothingToBuy: false });
    expect(r.best?.stores.find((s) => s.id === "b")?.items.map((l) => l.key)).toContain("y");
  });

  it("still takes part in the choice when it is the only thing on the list (nothing else to choose by)", () => {
    const r = planShopping([item("y")], stores, [offer("y", "b", 0.5)], req());
    expect(r.best?.stores.map((s) => s.id)).toEqual(["b"]);
    expect(r.best?.missing).toEqual([]);
  });
});

describe("an offer with a comparison price still counts as bought", () => {
  const items = [item("x"), item("y")];
  it("a regular price of the item in another store is the comparison", () => {
    const rows = [price("x", "a", 1), price("x", "b", 1), offer("y", "b", 0.5), price("y", "c", 2)];
    const r = planShopping(items, [...stores, store("c")], rows, req());
    expect(r.best?.stores.map((s) => s.id)).toEqual(["b"]);
    expect(r.best?.missing).toEqual([]);
  });
  it("a regular price of the same store is the comparison", () => {
    const rows = [price("x", "a", 1), price("x", "b", 1), offer("y", "b", 0.5), price("y", "b", 0.9)];
    const r = planShopping(items, stores, rows, req());
    expect(r.best?.stores.map((s) => s.id)).toEqual(["b"]);
  });
  it("a reference price (an estimate) is the comparison", () => {
    const rows = [price("x", "a", 1), price("x", "b", 1), offer("y", "b", 0.5)];
    const r = planShopping(items, stores, rows, req({ estimate: (i) => (i === 1 ? 2 : undefined) }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["b"]);
  });
});

describe("the offer does not decide the store count", () => {
  it("two offers at different prices: the store with the cheaper regular price still wins its store count", () => {
    // x: a 1.00, b 0.80. y: only offers, b 1.00 and c 0.50 (no regular price). Without y, b wins (0.80 against 1.00).
    const rows = [price("x", "a", 1), price("x", "b", 0.8), offer("y", "b", 1), offer("y", "c", 0.5)];
    const r = planShopping([item("x"), item("y")], [store("a"), store("b"), store("c")], rows, req({ storeCount: 1 }));
    expect(r.byStoreCount[0]?.stores.map((s) => s.id)).toEqual(["b"]);
    expect(r.best?.stores.map((s) => s.id)).toEqual(["b"]);
    // The number shown still counts y at b's own offer price.
    expect(r.best?.ranking).toBe(1.8);
    expect(r.best?.choice).toBe(0.8);
  });

  it("an item without any price does not switch the exception off: the offer is still bought", () => {
    const r = planShopping([item("y"), item("z")], stores, [offer("y", "b", 0.5)], req());
    expect(r.best).not.toBeNull();
    expect(r.best?.stores.flatMap((s) => s.items).map((l) => l.key)).toEqual(["y"]);
    expect(r.best?.missing.map((m) => m.key)).toEqual(["z"]);
  });
});

describe("the shown number decides which variants are shown, the offer does not pick the candidates", () => {
  it("a variant whose shown number is not lower than the one before is not shown, though its choice number is lower", () => {
    // x: a 1.00, b 0.90. w: a 1.00, d 0.50. y: only offers, c 0.50 and b 2.00.
    const rows = [
      price("x", "a", 1),
      price("x", "b", 0.9),
      price("w", "a", 1),
      price("w", "d", 0.5),
      offer("y", "c", 0.5),
      offer("y", "b", 2),
    ];
    const all = [store("a"), store("b"), store("c"), store("d")];
    const r = planShopping([item("x"), item("w"), item("y")], all, rows, req({ storeCount: 2 }));
    const [one, two] = r.byStoreCount;
    expect(one?.ranking).toBe(2.5);
    expect(two?.stores.map((s) => s.id).sort()).toEqual(["b", "d"]);
    expect(two).toMatchObject({ choice: 1.4, ranking: 3.4 });
    expect(variantList(r.byStoreCount).map((v) => v.stores)).toEqual([1]);
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
  });

  it("with 9 stores, a store that has only offers without a comparison price does not take a candidate place", () => {
    const nine = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "z"].map(store);
    const rows = [
      ...nine.slice(0, 8).map((s) => price("x", s.id, 1)),
      offer("o1", "z", 0.5),
      offer("o2", "z", 0.5),
      offer("o3", "z", 0.5),
    ];
    const r = planShopping([item("x"), item("o1"), item("o2"), item("o3")], nine, rows, req());
    expect(r.leftOut).toEqual([]);
    // Z has prices (offers) in the note: it is not "ohne Preise", it only does not pick a candidate place.
    expect(r.noPrices).toEqual([]);
    expect(r.best?.stores.map((s) => s.id)).toEqual(["s1"]);
  });
});

describe("the page says one thing about a store that has only such offers", () => {
  const items = [item("x"), item("y")];
  const rows = [price("x", "a", 1), offer("y", "b", 0.5)];
  it("is not listed as a store without prices while its offer is named as the cheapest elsewhere", () => {
    const r = planShopping(items, stores, rows, req());
    expect(r.noPrices).toEqual([]);
    expect(r.leftOut).toEqual([]);
    expect(r.best?.missing).toMatchObject([{ key: "y", store: "B", price: 0.5, noComparison: true }]);
  });
  it("a store with no price at all is still listed as without prices", () => {
    const r = planShopping(items, [...stores, store("c")], rows, req());
    expect(r.noPrices).toEqual(["C"]);
  });
});

describe("a chosen store that has only such an offer (ADR 0016, choice 4)", () => {
  const items = [item("x"), item("y")];
  const rows = [price("x", "a", 1), offer("y", "b", 0.5)];
  const chosen = (perStoreCost: number) =>
    planShopping(items, stores, rows, req({ mode: "chosen", chosen: ["a", "b"], settings: { perStoreCost } }));
  it("is visited because the user chose it: the offer is bought there and the store cost counts", () => {
    const r = chosen(2);
    expect(r.best?.stores.find((s) => s.id === "b")).toMatchObject({ nothingToBuy: false, sum: 0.5 });
    expect(r.best).toMatchObject({ storeCost: 2, total: 3.5 });
  });
  it("gives no hint for the store that holds only the offer: it names no item and counts no saving", () => {
    // The hint for A (x costs less than the store and trip) is its own; B, which holds only the offer, gets none (before: "B nur für : ...", no items).
    expect(chosen(2).hints.map((h) => h.store)).toEqual(["A"]);
    expect(chosen(2).hints.every((h) => h.items.length > 0)).toBe(true);
  });
  it("still gives the hint for a store whose other items are cheap enough to drop", () => {
    const more = [item("x"), item("w"), item("y")];
    const p = [price("x", "a", 1), price("w", "a", 1), price("w", "b", 0.9), offer("y", "b", 0.5)];
    const r = planShopping(more, stores, p, req({ mode: "chosen", chosen: ["a", "b"], settings: { perStoreCost: 2 } }));
    expect(r.hints.find((h) => h.store === "B")).toMatchObject({ kind: "detour", items: ["w"] });
  });
});

describe("only a real regular price is a comparison price (ADR 0016, choice 5)", () => {
  const items = [item("x"), item("y")];
  const base = [price("x", "a", 1), price("x", "b", 1), offer("y", "b", 0.5)];
  const placed = (extra: PriceRow) =>
    planShopping(items, [...stores, store("c")], [...base, extra], req()).best?.stores.map((s) => s.id);
  it("a substitute product's price in another store is an estimate, not a comparison: the offer does not pull b", () => {
    expect(placed(price("y", "c", 2, { substitute: true }))).toEqual(["a"]);
  });
  it("a fallback row (a general item's price) is not a comparison either", () => {
    expect(placed(price("y", "c", 2, { fallback: true }))).toEqual(["a"]);
  });
  it("an ai-no row (a price of a product the check rated as a poor match) is not a comparison either", () => {
    expect(placed(price("y", "c", 2, { aiNo: true }))).toEqual(["a"]);
  });
  it("a struck-through earlier price is a regular price and keeps the offer a bought item", () => {
    expect(placed(price("y", "c", 2, { earlier: true }))).toEqual(["b"]);
  });
});

describe("an offer without a comparison price on the page with one total (#432, ADR 0016)", () => {
  const HEAD = [
    "## A",
    "- Distance: 1 km",
    "",
    "## B",
    "- Distance: 1 km",
    "",
    "## C",
    "- Distance: 1 km",
    "",
    "## Prices",
    "",
    "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ].join("\n");
  const page = (rows: string[], list = "- [ ] Milch\n- [ ] Kaviar\n") => {
    const input = planInput(list, `${HEAD}\n${rows.join("\n")}\n`);
    const r = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0, perKm: 0, minSaving: 0 } };
    return planView(runPlan(input, r), input, r)!;
  };
  const milk = [
    "| A | Milch |  | 1 | 1 l |  |  | 2026-11-30 | manual |",
    "| B | Milch |  | 1 | 1 l |  |  | 2026-11-30 | manual |",
  ];
  const caviar = "| B | Kaviar |  | 0.5 | 1 | 2026-11-30 | 2026-12-06 | 2026-11-30 | flyer |";

  it("stays out of the one total of the plan and is listed as not bought", () => {
    const v = page([...milk, caviar]);
    expect(v.stores.map((s) => s.name)).toEqual(["A"]);
    expect(v.variants).toEqual([]);
    expect(v.shown).toBe(v.total);
    expect(v.estimated).toBe(0);
    expect(v.missing.map((m) => m.name)).toEqual(["Kaviar"]);
    expect(v.missingLeftOut).toBe(1);
  });
  it("beside variant buttons the shown number is the ranking and the offer stands as not in this plan", () => {
    // Milch cheaper at A (1) than B (2), Wein only at C: {A} leaves Wein out, {A,C} buys it; the offer is only at B.
    const v = page(
      [
        "| A | Milch |  | 1 | 1 l |  |  | 2026-11-30 | manual |",
        "| B | Milch |  | 2 | 1 l |  |  | 2026-11-30 | manual |",
        "| C | Wein |  | 4 | 1 |  |  | 2026-11-30 | manual |",
        caviar,
      ],
      "- [ ] Milch\n- [ ] Wein\n- [ ] Kaviar\n",
    );
    expect(v.variants.length).toBeGreaterThanOrEqual(2);
    // Plan {A}: Milch 1; Wein (4, at C) and the offer (0.5, at B) are bought elsewhere and sit in the one number as "not in this plan".
    expect(v.stores.map((s) => s.name)).toEqual(["A"]);
    expect(v.total).toBe(1);
    expect(v.shown).toBe(5.5);
    expect(v.elsewhere).toBe(4.5);
    expect(v.missing.find((m) => m.name === "Kaviar")?.elsewhere).toMatchObject({ store: "B", price: 0.5 });
    expect(v.missingLeftOut).toBe(0);
    expect(v.estimated).toBe(0);
    expect(v.missing.map((m) => m.name)).toContain("Kaviar");
  });
});
