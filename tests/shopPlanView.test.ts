// The view of the shopping plan (#238): names from the list, offers, old prices, missing items, hints and the empty states.
// Self-written data.
import { describe, expect, it } from "vitest";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planEmpty, planView } from "../src/shopPlanView";

const HEAD = `# Stores

## Lidl
- Distance: 2 km

## Aldi
- Distance: 3 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
`;
const ROWS = [
  "| Aldi | Milch |  | 0.99 | 1 l | 2026-11-26 | 2026-12-06 | 2026-11-26 | flyer (app) |",
  "| Lidl | Mehl |  | 1.19 | 1 kg |  |  | 2026-06-02 | manual |",
  "| Lidl | Milch |  | 1.40 | 1 l |  |  | 2026-11-20 | manual |",
  "| Aldi | Brot |  | 2 |  |  |  | 2026-11-20 | manual |",
].join("\n");
const LIST = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Nudeln\n- [ ] Kaviar\n";

const view = (list: string, stores: string, mode: "atMost" | "chosen" = "atMost", chosen: string[] = []) => {
  const input = planInput(list, stores);
  const req = { today: "2026-12-01", mode, chosen, settings: { perStoreCost: 0, perKm: 0, minSaving: 0 } };
  return planView(runPlan(input, req), input, req);
};

describe("planEmpty", () => {
  it("names why there is no plan", () => {
    expect(planEmpty(planInput(LIST, ""))).toBe("noStores");
    expect(planEmpty(planInput(LIST, "## Lidl\n- Distance: 1 km\n"))).toBe("noPrices");
    expect(planEmpty(planInput("", HEAD + ROWS))).toBe("noItems");
    expect(planEmpty(planInput(LIST, HEAD + ROWS))).toBeNull();
  });
  it("gives no view without items", () => {
    expect(view("", HEAD + ROWS)).toBeNull();
  });
});

describe("storePrices (#673)", () => {
  const v = view(LIST, HEAD + ROWS)!;
  it("gives each item's usable price per store from the lookup the plan is made of, and none where a store has none", () => {
    const milk = v.itemNames.indexOf("Milch");
    expect(v.storePrices[milk].Aldi.price).toBe(0.99);
    expect(v.storePrices[milk].Lidl.price).toBe(1.4);
    expect(v.storePrices[v.itemNames.indexOf("Mehl")]).toEqual({ Lidl: { price: 1.19 } });
    expect(v.storePrices[v.itemNames.indexOf("Kaviar")]).toEqual({});
  });
  it("marks a price that is a guess from piece weights as an estimate", () => {
    const rows = ROWS + "\n| Lidl | Zwiebeln |  | 1.50 | 1 kg |  |  | 2026-11-30 | manual |";
    const w = view("- [ ] 2 Zwiebeln\n", HEAD + rows)!;
    expect(w.storePrices[0].Lidl).toMatchObject({ estimate: true });
  });
});

describe("planView", () => {
  const v = view(LIST, HEAD + ROWS)!;
  it("marks an offer with its end and the app-only mark, and an old regular price with the day it was seen", () => {
    const aldi = v.stores.find((s) => s.name === "Aldi")!;
    expect(aldi.lines[0]).toMatchObject({
      title: "1 × 1 l Milch",
      price: 0.99,
      until: "2026-12-06",
      appOnly: true,
      offer: true,
    });
    const lidl = v.stores.find((s) => s.name === "Lidl")!;
    expect(lidl.lines[0]).toMatchObject({ old: true, seen: "2026-06-02" });
  });
  it("lists items without a price with the list's name, and what it costs", () => {
    expect(v.missing.map((m) => m.name)).toEqual(["Nudeln", "Kaviar"]);
    expect(v.total).toBeCloseTo(v.stores.reduce((a, s) => a + s.sum, 0) + v.storeCost + v.travelCost, 2);
    expect(v.travelCounted).toBe(true);
  });
  it("names the cheapest store elsewhere for an item the plan does not cover", () => {
    const only = view(LIST, HEAD + ROWS, "chosen", ["lidl"])!;
    expect(only.missing.find((m) => m.name === "Milch")).toBeUndefined();
    const aldiOnly = view(LIST, HEAD + ROWS, "chosen", ["aldi"])!;
    expect(aldiOnly.missing.find((m) => m.name === "Mehl")?.elsewhere).toEqual({ store: "Lidl", price: 1.19 });
  });
  it("says when there are no distances, and which stores lack one", () => {
    const none = view(LIST, HEAD.replace(/- Distance: 2 km\n/, "") + ROWS)!;
    expect(none.travelCounted).toBe(false);
    expect(none.noDistance).toEqual(["Lidl"]);
  });
  it("shows a chosen store with nothing to buy", () => {
    const r = view("- [ ] 1 l Milch\n", HEAD + ROWS, "chosen", ["aldi", "lidl"])!;
    expect(r.stores.find((s) => s.name === "Lidl")?.nothingToBuy).toBe(true);
  });
});

// Prices and a list for the amounts, units, general items and detours.
const PH = `## Lidl
- Distance: 1 km

## Aldi
- Distance: 2 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
`;
const plan = (list: string, rows: string[], mode: "atMost" | "chosen" = "atMost", chosen: string[] = []) =>
  view(list, PH + rows.join("\n"), mode, chosen)!;
const missingOf = (v: ReturnType<typeof plan>, name: string) => v.missing.find((m) => m.name === name);

describe("why an item has no price", () => {
  it("6 eggs against a price for 1 kg (no piece weight for eggs): the reason names the kinds", () => {
    const v = plan("- [ ] 6 Eier\n", ["| Lidl | Eier |  | 1.50 | 1 kg |  |  | 2026-11-20 | manual |"]);
    expect(missingOf(v, "Eier")?.why).toEqual({ kind: "unit", have: ["weight"], need: "count", needText: "6" });
  });
  it("bananas without an amount against a price per kg", () => {
    const v = plan("- [ ] Bananen\n", ["| Lidl | Bananen |  | 1.99 | per kg |  |  | 2026-11-20 | manual |"]);
    expect(missingOf(v, "Bananen")?.why).toMatchObject({ kind: "unit", have: ["weight"], need: "none" });
  });
  it("no row at all, and only an offer that is over", () => {
    const rows = ["| Lidl | Milch |  | 1 | 1 l | 2026-11-01 | 2026-11-10 | 2026-11-01 | flyer |"];
    const v = plan("- [ ] Kaviar\n- [ ] Milch\n", rows);
    expect(missingOf(v, "Kaviar")?.why).toEqual({ kind: "none" });
    expect(missingOf(v, "Milch")?.why).toEqual({ kind: "expired" });
  });
});

describe("amounts and packs", () => {
  it("2 onions against a price per piece: priced by the piece", () => {
    const v = plan("- [ ] 2 Zwiebeln\n", ["| Lidl | Zwiebeln |  | 0.30 | per piece |  |  | 2026-11-20 | manual |"]);
    expect(v.stores[0].lines[0]).toMatchObject({ title: "2 Zwiebeln", price: 0.6 });
    const v2 = plan("- [ ] 2 Zwiebeln\n", ["| Lidl | Zwiebeln |  | 0.30 | 1 Stück |  |  | 2026-11-20 | manual |"]);
    expect(v2.stores[0].lines[0].price).toBe(0.6);
  });
  it("2 cans of 400 g against a 400 g pack: 2 packs", () => {
    const v = plan("- [ ] 2 Dosen Tomaten (400 g)\n", [
      "| Lidl | Tomaten |  | 0.89 | 400 g |  |  | 2026-11-20 | manual |",
    ]);
    expect(v.stores[0].lines[0]).toMatchObject({
      title: "2 × 400 g Tomaten",
      price: 1.78,
      packs: { count: 2, pack: "400 g" },
    });
  });
  it("shows the pack count of milk and the plain amount of loose goods", () => {
    const v = plan("- [ ] 1,5 l Milch\n- [ ] 250 g Linsen\n", [
      "| Lidl | Milch |  | 1.10 | 1 l |  |  | 2026-11-20 | manual |",
      "| Lidl | Linsen |  | 4 | per kg |  |  | 2026-11-20 | manual |",
    ]);
    const lines = v.stores[0].lines.map((l) => l.title);
    expect(lines).toContain("2 × 1 l Milch");
    expect(lines).toContain("250 g Linsen");
  });
});

describe("a general item in the price book", () => {
  it("Mehl covers Weizenmehl and says so, but not Dinkelmehl", () => {
    const v = plan("- [ ] 1 kg Weizenmehl\n- [ ] 1 kg Dinkelmehl\n", [
      "| Lidl | Mehl |  | 1.19 | 1 kg |  |  | 2026-11-20 | manual |",
    ]);
    expect(v.stores[0].lines).toHaveLength(1);
    expect(v.stores[0].lines[0]).toMatchObject({ label: "Mehl", price: 1.19 });
    expect(missingOf(v, "Dinkelmehl")?.why).toEqual({ kind: "none" });
  });
});

describe("a general item as a fallback", () => {
  it("is used only by a store that has no price of its own for the item", () => {
    const rows = [
      "| Lidl | Mehl |  | 1.19 | 1 kg |  |  | 2026-11-20 | manual |",
      "| Lidl | Weizenmehl |  | 1.59 | 1 kg |  |  | 2026-11-20 | manual |",
      "| Aldi | Mehl |  | 0.89 | 1 kg |  |  | 2026-11-20 | manual |",
    ];
    const v = plan("- [ ] 1 kg Weizenmehl\n", rows, "chosen", ["lidl"]);
    expect(v.stores[0].lines[0]).toMatchObject({ price: 1.59 });
    expect(v.stores[0].lines[0].label).toBeUndefined();
    const both = plan("- [ ] 1 kg Weizenmehl\n", rows, "chosen", ["lidl", "aldi"]);
    expect(both.stores.find((s) => s.name === "Aldi")?.lines[0]).toMatchObject({ price: 0.89, label: "Mehl" });
    expect(both.stores.find((s) => s.name === "Lidl")?.lines).toHaveLength(0);
  });
  it("is used when the store's own price is an offer that is over, and the line says so", () => {
    const v = plan("- [ ] 1 kg Weizenmehl\n", [
      "| Lidl | Weizenmehl |  | 0.99 | 1 kg | 2026-11-01 | 2026-11-10 | 2026-11-01 | flyer |",
      "| Lidl | Mehl |  | 1.19 | 1 kg |  |  | 2026-11-20 | manual |",
    ]);
    expect(v.stores[0].lines[0]).toMatchObject({ price: 1.19, label: "Mehl", ownExpired: true });
  });
  it("is not taken from a row without a readable pack amount", () => {
    const v = plan("- [ ] 1 kg Weizenmehl\n", ["| Lidl | Mehl |  | 1.19 |  |  |  | 2026-11-20 | manual |"]);
    expect(v.missing[0].name).toBe("Weizenmehl");
    expect(v.missing[0].why).toEqual({ kind: "none" });
  });
  it("never takes a price per kg for a more specific item, only a pack", () => {
    const v = plan("- [ ] 1 kg Weizenmehl\n", ["| Lidl | Mehl |  | 1.19 | per kg |  |  | 2026-11-20 | manual |"]);
    expect(v.missing[0].name).toBe("Weizenmehl");
    expect(v.missing[0].why).toEqual({ kind: "none" });
  });
});

describe("a need from a container", () => {
  it("takes a pack price but not a price per kg", () => {
    const loose = ["| Lidl | Tomaten |  | 2.50 | per kg |  |  | 2026-11-20 | manual |"];
    const v = plan("- [ ] 2 Dosen Tomaten (400 g)\n", loose);
    expect(v.missing[0].why).toMatchObject({ kind: "unit", have: ["loose"] });
    const w = plan("- [ ] 800 g Tomaten\n", loose);
    expect(w.stores[0].lines[0].price).toBe(2);
  });
});

describe("why, more", () => {
  it("says when only app prices exist and they are switched off", () => {
    const input = planInput("- [ ] Milch\n", PH + "| Lidl | Milch |  | 1 | 1 l |  |  | 2026-11-20 | flyer (app) |");
    const req = { today: "2026-12-01", mode: "atMost" as const, settings: { includeAppOnly: false } };
    const v = planView(runPlan(input, req), input, req)!;
    expect(v.missing[0].why).toEqual({ kind: "appOnly" });
  });
  it("matches missing items to their rows even when two items share a key", () => {
    const v = plan("- [ ] 300 g Eier\n- [ ] 2 Eier\n", [
      "| Lidl | Eier |  | 1.5 | per kg |  |  | 2026-11-20 | manual |",
    ]);
    expect(v.missing.map((m) => m.name)).toEqual(["Eier"]);
    expect(v.missing[0].why).toMatchObject({ kind: "unit", need: "count", needText: "2" });
  });
});

describe("detours", () => {
  const rows = [
    "| Lidl | Milch |  | 1 | 1 l |  |  | 2026-11-20 | manual |",
    "| Lidl | Brot |  | 1 |  |  |  | 2026-11-20 | manual |",
    "| Lidl | Eier |  | 2 |  |  |  | 2026-11-20 | manual |",
    "| Aldi | Mehl |  | 1 | 1 kg |  |  | 2026-11-20 | manual |",
    "| Aldi | Salz |  | 0.5 | 1 kg |  |  | 2026-11-20 | manual |",
    "| Lidl | Salz |  | 0.5 | 1 kg |  |  | 2026-11-20 | manual |",
  ];
  it("a store only for flour is shown with what it costs, without saves and without advice to drop it", () => {
    const req = {
      today: "2026-12-01",
      mode: "chosen" as const,
      chosen: ["lidl", "aldi"],
      settings: { perStoreCost: 2, perKm: 0.3 },
    };
    const input = planInput("- [ ] 1 l Milch\n- [ ] Brot\n- [ ] Eier\n- [ ] 1 kg Mehl\n", PH + rows.join("\n"));
    const v = planView(runPlan(input, req), input, req)!;
    const h = v.hints.find((x) => x.store === "Aldi");
    expect(h?.items).toEqual(["Mehl"]);
    expect(h?.saves).toBeUndefined();
    expect(h?.costs).toBeGreaterThan(0);
  });
});

describe("the plan does not change what it is given", () => {
  it("runs on frozen input", () => {
    const input = planInput(LIST, HEAD + ROWS);
    const deep = (o: unknown): void => {
      if (!o || typeof o !== "object") return;
      for (const v of Object.values(o)) deep(v);
      Object.freeze(o);
    };
    deep(input);
    expect(() => runPlan(input, { today: "2026-12-01", mode: "atMost" })).not.toThrow();
  });
});

describe("only these stores, a price of another store that rests on a conversion", () => {
  const rows = [
    "| Lidl | Milch |  | 1 | 1 l |  |  | 2026-11-20 | manual |",
    "| Aldi | Olivenöl |  | 3 | 500 ml |  |  | 2026-11-20 | manual |",
  ];
  const list = "- [ ] 1 l Milch\n- [ ] 2 EL Olivenöl\n";
  it("in a store of a full-range chain counts at the usual price as an estimate, once (P4 of 07.12.2026)", () => {
    const v = plan(list, rows, "chosen", ["lidl"]);
    expect(v.missing.find((m) => m.name === "Olivenöl")).toMatchObject({ usual: 3, elsewhere: { store: "Aldi" } });
    expect(v.fullRange).toBe(true);
    expect(v.shown).toBe(4);
    expect(v.estimated).toBe(3);
    expect(v.elsewhere).toBe(0);
    expect(v.missingLeftOut).toBe(0);
  });
});
