// Items bought at a store chosen by hand (#659, ADR 0012 amended 16.12.2026): the planner buys a pinned item at its store, every variant holds the pinned stores (pins win over the
// maximum of stores), the sums count the item there (with its price, else as without a price), and a pin to a store that is not a candidate is ignored. Fixed data, no clock.
import { describe, expect, it } from "vitest";
import { planShopping } from "../src/shopPlan";
import { pinIndexes, pinMatches, pinsOf, otherStoresOf } from "../src/shopPlanPins";
import { adviceText, planAdvice } from "../src/shopPlanAdvice";
import { setLanguage } from "../src/i18n";
import { missingText as missingTextOf } from "../src/ui/shopPlanParts";
import { variantList } from "../src/shopVariants";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import type { PlanRequest, PriceRow, ShopItem, ShopStore } from "../src/shopPlan";

const TODAY = "2026-12-01";
const A: ShopStore = { id: "a", name: "Markt A", km: 1 };
const B: ShopStore = { id: "b", name: "Markt B", km: 2 };
const C: ShopStore = { id: "c", name: "Markt C", km: 3 };
const item = (key: string, pin?: string): ShopItem => ({ key, name: key, ...(pin ? { pin } : {}) });
const price = (i: string, s: string, p: number): PriceRow => ({ item: i, store: s, price: p });
const atMost = (extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  ...extra,
  settings: { perStoreCost: 0, perKm: 0, minSaving: 0, ...extra.settings },
});
const chosen = (ids: string[]): PlanRequest => ({ ...atMost(), mode: "chosen", chosen: ids });
const at = (r: ReturnType<typeof planShopping>, key: string) =>
  r.best?.stores.find((s) => s.items.some((l) => l.key === key))?.name;

describe("which store a pin names", () => {
  it("finds the store by its name or id, in any case, and ignores a store that is not a candidate", () => {
    expect(pinMatches("markt a", A)).toBe(true);
    expect(pinMatches("b", B)).toBe(true);
    expect(pinMatches("Markt B", A)).toBe(false);
    expect(pinIndexes([item("x", "Markt B"), item("y"), item("z", "Nowhere")], [A, B])).toEqual([
      1,
      undefined,
      undefined,
    ]);
    expect(pinsOf([item("x", "markt b"), item("y")], [A, B])).toEqual({ 0: "Markt B" });
    expect(otherStoresOf([A, B, C], [{ name: "Markt B" }])).toEqual(["Markt A", "Markt C"]);
  });
});

describe("a pinned item", () => {
  // milk is cheaper at A, bread only costs the same everywhere.
  const rows = [
    price("milch", "a", 1),
    price("milch", "b", 1.5),
    price("brot", "a", 2),
    price("brot", "b", 2),
    price("brot", "c", 2),
  ];

  it("changes nothing without a pin", () => {
    const r = planShopping([item("milch"), item("brot")], [A, B, C], rows, atMost());
    expect(at(r, "milch")).toBe("Markt A");
    expect(r.best?.stores).toHaveLength(1);
  });

  it("is bought at its store at that store's price, though another is cheaper, and the store is in the plan", () => {
    const r = planShopping([item("milch", "Markt B"), item("brot")], [A, B, C], rows, atMost());
    expect(at(r, "milch")).toBe("Markt B");
    expect(r.best?.stores.map((s) => s.name)).toContain("Markt B");
    const line = r.best?.stores.find((s) => s.name === "Markt B")?.items.find((l) => l.key === "milch");
    expect(line?.price).toBe(1.5);
    expect(r.best?.priceSum).toBe(3.5);
    expect(line?.item).toBe(0);
  });

  it("is in every variant: each holds the pinned store, and a variant with fewer stores than pins does not exist", () => {
    const r = planShopping(
      [item("milch", "Markt B"), item("brot")],
      [A, B, C],
      rows,
      atMost({ settings: { maxStores: 3 } }),
    );
    const list = variantList(r.byStoreCount);
    expect(list.length).toBeGreaterThan(0);
    for (const v of list) expect(v.plan.stores.map((s) => s.name)).toContain("Markt B");
    expect(r.byStoreCount.map((p) => p?.stores.length)).not.toContain(0);
  });

  it("wins over the maximum of stores: the variant may have more stores than the limit", () => {
    const items = [item("milch", "Markt B"), item("brot", "Markt C"), item("eier", "Markt A")];
    const prices = [price("milch", "b", 1), price("brot", "c", 1), price("eier", "a", 1)];
    const r = planShopping(items, [A, B, C], prices, atMost({ settings: { maxStores: 1 } }));
    expect(r.best?.stores.map((s) => s.name).sort()).toEqual(["Markt A", "Markt B", "Markt C"]);
    expect(r.byStoreCount).toHaveLength(3);
    expect(r.byStoreCount.slice(0, 2)).toEqual([null, null]);
  });

  it("is a candidate even where its store has no price for anything, and the item counts as without a price", () => {
    const r = planShopping([item("milch", "Markt C"), item("brot")], [A, B, C], rows.slice(0, 4), atMost());
    const c = r.best?.stores.find((s) => s.name === "Markt C");
    expect(c).toMatchObject({ nothingToBuy: false, items: [], sum: 0 });
    // the item is missing from the priced lines, counted at its usual price in the ranking, as every item without a price here
    expect(r.best?.missing.map((m) => m.key)).toContain("milch");
    expect(r.best?.ranking).toBeGreaterThan(r.best?.total ?? 0);
    // every variant holds the store
    for (const p of r.byStoreCount) if (p) expect(p.stores.map((s) => s.name)).toContain("Markt C");
  });

  it("pays the cost of the extra store, and gives no detour hint for the pinned store", () => {
    const r = planShopping(
      [item("milch", "Markt B"), item("brot")],
      [A, B],
      rows,
      atMost({ settings: { perStoreCost: 2, perKm: 0.3 } }),
    );
    const two = r.byStoreCount[1];
    expect(two?.storeCost).toBe(2);
    expect(two?.stores.map((s) => s.name).sort()).toEqual(["Markt A", "Markt B"]);
    expect(r.hints.map((h) => h.store)).not.toContain("Markt B");
  });

  it("does not take an offer without a comparison price out of the pin", () => {
    const offer: PriceRow = { item: "milch", store: "b", price: 0.5, from: "2026-11-30", until: "2026-12-06" };
    const r = planShopping([item("milch", "Markt B"), item("brot")], [A, B], [offer, price("brot", "a", 2)], atMost());
    expect(at(r, "milch")).toBe("Markt B");
    expect(r.best?.missing.map((m) => m.key)).not.toContain("milch");
  });

  it("wins in the mode with chosen stores: its store is visited though it is not ticked, and the view names the pin", () => {
    const r = planShopping([item("milch", "Markt B"), item("brot")], [A, B, C], rows, chosen(["a"]));
    expect(r.best?.stores.map((s) => s.name).sort()).toEqual(["Markt A", "Markt B"]);
    expect(at(r, "milch")).toBe("Markt B");
  });

  it("visits an unticked pinned store only for its pinned items: unpinned items stay on the ticked stores", () => {
    // bread is cheapest at C (not ticked, nothing pinned there but milk): it must stay at A
    const prices = [price("milch", "a", 1), price("milch", "c", 1.5), price("brot", "a", 2), price("brot", "c", 0.5)];
    const r = planShopping([item("milch", "Markt C"), item("brot")], [A, B, C], prices, chosen(["a"]));
    expect(at(r, "milch")).toBe("Markt C");
    expect(at(r, "brot")).toBe("Markt A");
    expect(r.best?.stores.map((s) => s.name).sort()).toEqual(["Markt A", "Markt C"]);
  });

  it("is bought at its store in the mode with chosen stores, which then is visited", () => {
    const r = planShopping([item("milch", "Markt B"), item("brot")], [A, B, C], rows, chosen(["a", "b"]));
    expect(at(r, "milch")).toBe("Markt B");
  });

  it("is ignored when the store is not among the stores given (a store set to no, or removed)", () => {
    const r = planShopping([item("milch", "Markt Z"), item("brot")], [A, B], rows, atMost());
    expect(at(r, "milch")).toBe("Markt A");
  });
});

describe("from the Stores note to the view", () => {
  const NOTE = [
    "# Stores",
    "",
    "## Lidl",
    "- Distance: 2 km",
    "",
    "## Aldi",
    "- Distance: 3 km",
    "",
    "## Prices",
    "",
    "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    "| Lidl | Milch |  | 1.40 | 1 l |  |  | 2026-11-30 | manual |",
    "| Aldi | Milch |  | 0.99 | 1 l |  |  | 2026-11-30 | manual |",
    "",
    "## Product choices",
    "",
    "| Item | Store | Product | Choice |",
    "| --- | --- | --- | --- |",
    "| Milch | aldi |  | hier kaufen |",
    "| Eier | Nowhere |  | buy here |",
    "",
  ].join("\n");
  const req = { today: TODAY, mode: "atMost" as const, chosen: [], settings: { minSaving: 0 } };

  it("reads the pin of an item (the word in either language, the store by its name) and drops one to a store that is not used", () => {
    const input = planInput("- [ ] 1 l Milch\n- [ ] 6 Eier\n", NOTE);
    // the planner gets the store as written; a pin to a store it may not use is ignored there and in the view
    expect(input.items.map((i) => i.pin)).toEqual(["aldi", "Nowhere"]);
    const view = planView(runPlan(input, req), input, req)!;
    expect(view.itemNames).toEqual(["Milch", "Eier"]);
    expect(view.pins).toEqual({ 0: "Aldi" });
  });

  it("shows the pin in the mode 'Only these stores' too: the pinned store is visited though it is not ticked", () => {
    const input = planInput("- [ ] 1 l Milch\n", NOTE);
    const chosenReq = { ...req, mode: "chosen" as const, chosen: ["lidl"] };
    const view = planView(runPlan(input, chosenReq), input, chosenReq)!;
    expect(view.pins).toEqual({ 0: "Aldi" });
    expect(view.stores.map((s) => s.name).sort()).toEqual(["Aldi", "Lidl"]);
    // every pin of the view is a store of the plan: the sheet never shows a choice the plan ignores
    for (const store of Object.values(view.pins)) expect(view.stores.map((s) => s.name)).toContain(store);
  });

  it("changes nothing in the items without a pin, and tells the other used stores for the sheet", () => {
    const input = planInput("- [ ] 1 l Milch\n", NOTE.replace(/\| Milch \| aldi .*\n/, ""));
    expect(input.items[0].pin).toBeUndefined();
    const view = planView(runPlan(input, req), input, req)!;
    expect(view.pins).toEqual({});
    const visited = view.stores.map((s) => s.name);
    expect([...visited, ...view.otherStores].sort()).toEqual(["Aldi", "Lidl"]);
  });
});

describe("a pinned item without a price counts as the planner counts it", () => {
  it("keeps its substitute product in the view, so the breakdown does not call it an item without a price", () => {
    const baker: ShopStore = { id: "baker", name: "Baker", km: 1 };
    const market: ShopStore = { id: "market", name: "Market", km: 2 };
    const items = [item("brot", "Baker"), item("milch")];
    const prices: PriceRow[] = [
      { item: "brot", store: "market", price: 1.2, substitute: true },
      price("milch", "market", 1),
    ];
    const input = { items, stores: [baker, market], prices, choices: [], fetched: {} } as never;
    const req = { today: TODAY, mode: "atMost" as const, chosen: [], settings: { minSaving: 0 } };
    const view = planView(planShopping(items, [baker, market], prices, req), input, req)!;
    const bread = view.missing.find((m) => m.name === "brot")!;
    expect(bread.substitute).toEqual({ store: "Market", price: 1.2 });
    expect(bread.why).toEqual({ kind: "pinned", store: "Baker" });
    expect(missingTextOf(bread)).toBe("brot: no price at Baker, chosen by you");
    // counted like any item with a substitute price: not left out of the total
    expect(view.missingLeftOut).toBe(0);
  });
});

describe("the sentence of the page knows the pins", () => {
  const baker: ShopStore = { id: "baker", name: "Baker", km: 1 };
  const farm: ShopStore = { id: "farm", name: "Farm shop", km: 2 };
  it("names the stores the user chose items at, where no sentence about how many stores suffice is true (maximum 1, two stores pinned: the sentence adds that it is more than the maximum)", () => {
    const items = [item("milch", "Markt B"), item("brot", "Markt C")];
    const prices = [price("milch", "b", 1), price("brot", "c", 1)];
    const input = { items, stores: [A, B, C], prices, choices: [], fetched: {} } as never;
    const req = { today: TODAY, mode: "atMost" as const, chosen: [], settings: { maxStores: 1, minSaving: 0 } };
    const result = planShopping(items, [A, B, C], prices, req);
    const view = planView(result, input, req)!;
    setLanguage("en");
    expect(adviceText(planAdvice(view, "atMost")!)).toBe(
      "You chose items at Markt B and Markt C, more than your maximum of 1. The plan adds no other store.",
    );
    setLanguage("de");
    expect(adviceText(planAdvice(view, "atMost")!)).toBe(
      "Du hast Artikel bei Markt B und Markt C gewählt, mehr als dein Maximum von 1. Der Plan nimmt keinen weiteren Laden dazu.",
    );
    setLanguage("en");
  });

  it("keeps the pinned stores out of 'You shop only at ...' in the mode with chosen stores and names them apart", () => {
    const items = [item("milch", "Markt B"), item("brot")];
    const prices = [price("milch", "b", 1), price("brot", "a", 1)];
    const input = { items, stores: [A, B, C], prices, choices: [], fetched: {} } as never;
    const req = { today: TODAY, mode: "chosen" as const, chosen: ["a"], settings: { minSaving: 0 } };
    const view = planView(planShopping(items, [A, B, C], prices, req), input, req)!;
    expect(view.stores.map((s) => [s.name, !!s.pinOnly])).toEqual([
      ["Markt A", false],
      ["Markt B", true],
    ]);
    setLanguage("en");
    expect(adviceText(planAdvice(view, "chosen")!)).toBe(
      "You shop at Markt A and, for the items you chose, at Markt B.",
    );
    setLanguage("de");
    expect(adviceText(planAdvice(view, "chosen")!)).toBe(
      "Du kaufst bei Markt A ein und für deine gewählten Artikel bei Markt B.",
    );
    setLanguage("en");
  });

  it("keeps the usual sentences when there are variants (maximum 3, two stores pinned): the variants hold the pinned stores", () => {
    const items = [item("milch", "Markt A"), item("brot", "Markt B"), item("eier")];
    const prices = [
      price("milch", "a", 1),
      price("brot", "b", 1),
      price("eier", "a", 3),
      price("eier", "b", 3),
      price("eier", "c", 1),
    ];
    const input = { items, stores: [A, B, C], prices, choices: [], fetched: {} } as never;
    const req = { today: TODAY, mode: "atMost" as const, chosen: [], settings: { maxStores: 3, minSaving: 0 } };
    const view = planView(planShopping(items, [A, B, C], prices, req), input, req)!;
    expect(view.variants.length).toBeGreaterThanOrEqual(2);
    expect(planAdvice(view, "atMost")?.kind).not.toBe("pinned");
    for (const v of view.variants) expect(v.stores).toBeGreaterThanOrEqual(2);
  });

  it("does not name another store of the plan as the place 'elsewhere' for a pinned item that has no price at its store", () => {
    const items = [item("brot", "Baker"), item("milch", "Farm shop")];
    const market: ShopStore = { id: "market", name: "Market", km: 3 };
    const prices = [price("brot", "farm", 2), price("milch", "farm", 1), price("brot", "market", 1.5)];
    const input = { items, stores: [baker, farm, market], prices, choices: [], fetched: {} } as never;
    const req = { today: TODAY, mode: "atMost" as const, chosen: [], settings: { minSaving: 0 } };
    const result = planShopping(items, [baker, farm, market], prices, req);
    expect(result.best?.stores.map((s) => s.name).sort()).toEqual(["Baker", "Farm shop"]);
    const view = planView(result, input, req)!;
    const bread = view.missing.find((m) => m.name === "brot")!;
    // the data stays as the planner counts it (the breakdown and the sources read it); the words say "chosen by you"
    expect(bread.elsewhere).toBeDefined();
    expect(bread.why).toEqual({ kind: "pinned", store: "Baker" });
    // the pinned text wins over "cheapest elsewhere", also where another store outside the plan has a price
    expect(missingTextOf(bread)).toBe("brot: no price at Baker, chosen by you");
    expect(view.pins).toEqual({ 0: "Baker", 1: "Farm shop" });
  });
});
