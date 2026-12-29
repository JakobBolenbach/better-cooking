// The shopping list by store (#646): a row finds the line of the plan by the planner's item key, whatever the rows look like; subtotals and prices are the
// plan's, nothing is priced again. Self-written data.
import { describe, expect, it } from "vitest";
import { listItems, planInput, runPlan } from "../src/shopPlanItems";
import { planView, type PlanView } from "../src/shopPlanView";
import { readShoppingRows } from "../src/shoppingEdit";
import {
  groupByStore as group,
  isEstimate,
  mainStore,
  oldestSeen,
  planSummary,
  rowItems,
  storeSums,
} from "../src/shoppingByStore";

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
  "| Aldi | Milch |  | 0.99 | 1 l | 2026-11-26 | 2026-12-06 | 2026-11-26 | flyer |",
  "| Lidl | Mehl |  | 1.19 | 1 kg |  |  | 2026-11-30 | manual |",
  "| Lidl | Milch |  | 1.40 | 1 l |  |  | 2026-11-30 | manual |",
  "| Lidl | Eier |  | 2.50 | 10 |  |  | 2026-11-30 | manual |",
].join("\n");

const plan = (list: string, stores = HEAD + ROWS): PlanView => {
  const input = planInput(list, stores);
  const req = {
    today: "2026-12-01",
    mode: "atMost" as const,
    chosen: [],
    settings: { perStoreCost: 0, perKm: 0, minSaving: 0 },
  };
  return planView(runPlan(input, req), input, req)!;
};
const rowsOf = (list: string) => readShoppingRows(list).filter((r) => !r.checked);
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

/** The rows of the list text by store of its plan, the way the page asks: the items of the same text. */
const groupByStore = (rows: ReturnType<typeof rowsOf>, view: PlanView, text: string) =>
  group(rows, view, rowItems(listItems(text)));

describe("listItems", () => {
  it("says which item each open line went into; a can and loose goods of one key are two items", () => {
    const l = listItems("- [ ] 2 Dosen Tomaten (400 g)\n- [x] 1 Brot\n- [ ] 500 g Tomaten\n- [ ] 1 l Milch\n");
    expect(l.items.map((i) => i.name)).toEqual(["Tomaten", "Tomaten", "Milch"]);
    expect(l.itemOf).toEqual([0, 1, 2]);
  });
  it("sends parts of eggs to the egg item, leaves water of a recipe out on purpose and lets a line that gave way join its item", () => {
    const l = listItems(
      "- [ ] 2 Eigelb · Creme\n- [ ] 4 Eier\n- [ ] 500 ml Wasser · Suppe\n- [ ] 200 g Mehl\n- [ ] Mehl\n",
    );
    expect(l.itemOf[0]).toBe(l.itemOf[1]);
    expect(l.itemOf[2]).toBeNull();
    expect(l.itemOf[4]).toBe(l.itemOf[3]);
  });
  it("lets a line that gave way join the item that took its place, not the first item of its key", () => {
    const l = listItems("- [ ] 1 Dose Tomaten (400 g)\n- [ ] 500 g Tomaten\n- [ ] Tomaten\n");
    expect(l.items.map((i) => !!i.packOnly)).toEqual([true, false]);
    // "Tomaten" without an amount gives way to the loose goods, not to the can.
    expect(l.itemOf).toEqual([0, 1, 1]);
  });
  it("is the list the planner gets", () => {
    const text = "- [ ] 1 l Milch\n- [ ] 3 Eier\n";
    expect(listItems(text).items).toEqual(planInput(text, HEAD + ROWS).items);
  });
});

describe("groupByStore", () => {
  const list = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Kaviar\n- [x] 1 Brot\n";
  const v = plan(list);
  const by = (text: string, stores = HEAD + ROWS) => groupByStore(rowsOf(text), plan(text, stores), text);

  it("puts a row under the store that sells it with the plan's line, and a row nobody prices in the main store without a price", () => {
    const g = groupByStore(rowsOf(list), v, list);
    expect(g.sections.map((s) => s.store)).toEqual(v.stores.filter((s) => !s.nothingToBuy).map((s) => s.name));
    const milch = g.sections.flatMap((s) => s.items).find((i) => i.row.name === "Milch")!;
    expect(milch.line!.price).toBe(0.99);
    expect(milch.included).toBe(false);
    expect(g.noStore.items).toEqual([]);
    const caviar = g.sections.flatMap((s) => s.items).find((i) => i.row.name === "Kaviar")!;
    expect(caviar.line).toBeUndefined();
    expect([g.priced, g.open]).toEqual([2, 3]);
  });

  it("sums the lines of the rows shown, each line once, not the plan's own subtotal", () => {
    const all = groupByStore(rowsOf(list), v, list);
    for (const s of all.sections) expect(s.sum).toBe(v.stores.find((x) => x.name === s.store)!.sum);
    const part = group(rowsOf(list).slice(0, 1), v, rowItems(listItems(list)));
    expect(part.sections).toHaveLength(1);
    expect(part.sections[0].sum).toBe(0.99);
  });

  it("the plan line holds the plan total with its travel and stores; the sections stay partial sums of their rows", () => {
    const input = planInput(list, HEAD + ROWS);
    const req = {
      today: "2026-12-01",
      mode: "atMost" as const,
      chosen: [],
      settings: { perStoreCost: 5, perKm: 1, minSaving: 0 },
    };
    const costly = planView(runPlan(input, req), input, req)!;
    const g = groupByStore(rowsOf(list), costly, list);
    const s = planSummary(costly, 3);
    // one number on both pages: the plan total, the one that ranks the variants (ADR 0016 rule 3)
    expect(s.total).toBe(costly.shown);
    const rows = g.sections.reduce((t, x) => t + (x.sum ?? 0), 0);
    expect(costly.shown).toBeGreaterThan(rows);
    expect(costly.priceSum).toBeCloseTo(rows, 2);
  });

  it("gives an empty list nothing", () => {
    expect(group([], v, rowItems(listItems("")))).toEqual({
      sections: [],
      noStore: { items: [] },
      priced: 0,
      open: 0,
      totals: { total: v.shown, priced: 0, known: 0, real: 0, open: 0, estimated: v.estimated > 0 },
    });
  });

  it("matches robustly: several rows of one item share its line, the first carries the price", () => {
    const two = "- [ ] 1 l Milch · Kuchen\n- [ ] 500 ml Milch, kalt · Suppe\n- [ ] 1 kg Mehl\n";
    const g = by(two);
    const milk = g.sections.flatMap((s) => s.items).filter((i) => i.row.name.startsWith("Milch"));
    expect(milk.map((i) => i.included)).toEqual([false, true]);
    expect(milk[0].line).toBe(milk[1].line);
    expect(g.noStore.items).toEqual([]);
    // three rows, two items: one item counts once however many rows it is (the plan page counts items too)
    expect([g.priced, g.open]).toEqual([2, 2]);
  });

  it("matches a row the plan merged under another name (parts of eggs)", () => {
    const g = by("- [ ] 2 Eigelb · Creme\n- [ ] 4 Eier\n");
    expect(g.noStore.items).toEqual([]);
    expect(g.sections.flatMap((s) => s.items).map((i) => i.included)).toEqual([false, true]);
  });

  it("neither lists nor counts water of a recipe, which the plan leaves out on purpose", () => {
    const g = by("- [ ] 1 l Milch\n- [ ] 500 ml Wasser · Suppe\n");
    expect(g.noStore.items).toEqual([]);
    expect([g.priced, g.open]).toEqual([1, 1]);
  });

  it("orders the rows of a store in the walk through it, not in the order of the note", () => {
    const mixed = "- [ ] 1 kg Mehl\n- [ ] 1 l Milch\n- [ ] 10 Eier\n";
    const lidl = by(mixed, HEAD + ROWS.replace("0.99", "1.99")).sections[0];
    const order = names(lidl.items.map((i) => i.row));
    expect(order).toHaveLength(3);
    expect(order.indexOf("Milch")).toBeLessThan(order.indexOf("Mehl"));
  });

  it("works from the plan of an earlier state of the list: rows checked off since are not there, the rest keep their lines", () => {
    const before = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n";
    const view = plan(before);
    const now = readShoppingRows("- [x] 1 l Milch\n- [ ] 1 kg Mehl\n").filter((r) => !r.checked);
    const g = group(now, view, rowItems(listItems(before)));
    expect(g.sections.flatMap((s) => s.items.map((i) => i.row.name))).toEqual(["Mehl"]);
    expect(g.sections[0].sum).toBe(1.19);
  });

  describe("one key, several items (a can and loose goods)", () => {
    const text = "- [ ] 2 Dosen Tomaten (400 g)\n- [ ] 500 g Tomaten\n- [ ] 1 l Milch\n";
    const row = (store: string, price: string, amount: string) =>
      `| ${store} | Tomaten |  | ${price} | ${amount} |  |  | 2026-11-30 | manual |`;
    const of = (g: ReturnType<typeof by>, name: string) =>
      g.sections.flatMap((s) => s.items.map((i) => ({ ...i, store: s.store }))).filter((i) => i.row.raw.includes(name));

    it("prices each row by its own item, in one store", () => {
      const g = by(text, HEAD + [row("Aldi", "0.99", "400 g"), row("Aldi", "1.80", "per kg")].join("\n"));
      const can = of(g, "Dosen")[0];
      const loose = of(g, "500 g")[0];
      expect(can.line!.item).not.toBe(loose.line!.item);
      expect(can.line!.price).toBe(1.98);
      expect(loose.line!.price).toBe(0.9);
    });

    it("sends a row whose item the plan does not price to 'No price', not to the line of the other item", () => {
      const g = by(text, HEAD + row("Lidl", "1.80", "per kg"));
      expect(of(g, "500 g")[0].line!.price).toBe(0.9);
      expect(of(g, "Dosen").every((i) => !i.line)).toBe(true);
      expect(g.noStore.items).toEqual([]);
      const can = g.sections.flatMap((s) => s.items).find((i) => i.row.raw.includes("Dosen"))!;
      expect(can.line).toBeUndefined();
    });

    it("never gives the can the line of the loose goods when the plan buys only the loose goods", () => {
      const g = by(text, HEAD + [row("Aldi", "0.99", "400 g"), row("Lidl", "0.50", "per kg")].join("\n"));
      const can = of(g, "Dosen");
      const loose = of(g, "500 g");
      expect([can.length, loose.length]).toEqual([1, 1]);
      expect(loose[0].line?.item).toBeDefined();
      expect(can[0].line).toBeUndefined();
      // the can has no price in this plan: it stands in the main store, here the store of the loose goods
      expect(can[0].store).toBe(loose[0].store);
    });
  });
});

describe("an item without a price (#658)", () => {
  const list = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] 10 Eier\n- [ ] Kaviar\n- [ ] Safran\n";
  const v = plan(list);
  const of = (g: ReturnType<typeof groupByStore>, store: string) => g.sections.find((s) => s.store === store)!;

  it("names the stop where the plan buys the most items as the main store", () => {
    const counts = v.stores.filter((s) => !s.nothingToBuy).map((s) => s.lines.length);
    expect(Math.max(...counts)).toBeGreaterThan(Math.min(...counts));
    const main = v.stores.find((s) => s.lines.length === Math.max(...counts))!;
    expect(mainStore(v)).toBe(main.name);
  });

  const store = (name: string, n: number, extra: Partial<PlanView["stores"][number]> = {}) =>
    ({
      name,
      nothingToBuy: false,
      sum: n,
      lines: Array.from({ length: n }, (_, i) => ({ item: i, title: "x", price: 1 })),
      ...extra,
    }) as PlanView["stores"][number];

  it("breaks a tie in favour of the first stop of the route and has none for a plan without a stop", () => {
    expect(mainStore({ ...v, stores: [store("A", 2), store("B", 2)] })).toBe("A");
    expect(mainStore({ ...v, stores: [store("A", 1), store("B", 2)] })).toBe("B");
    expect(mainStore({ ...v, stores: [] })).toBeUndefined();
    expect(mainStore({ ...v, stores: v.stores.map((s) => ({ ...s, nothingToBuy: true })) })).toBeUndefined();
  });

  it("prefers a stop of a full-range chain: a drinks store with more items does not win over an Aldi", () => {
    const view = { ...v, stores: [store("Drinks", 3), store("Aldi", 1, { fullRange: true })] };
    expect(mainStore(view)).toBe("Aldi");
    // among several full-range stops the one with the most items, then the first
    expect(mainStore({ ...view, stores: [...view.stores, store("Rewe", 2, { fullRange: true })] })).toBe("Rewe");
  });

  it("shows no sum for a store whose rows have no price", () => {
    const view = { ...v, stores: [store("Aldi", 0)] };
    const g = groupByStore(rowsOf("- [ ] Kaviar\n"), view, "- [ ] Kaviar\n");
    expect(g.sections.map((s) => [s.store, s.sum])).toEqual([["Aldi", undefined]]);
  });

  it("puts such rows into the main store's section without a price and without a section of their own", () => {
    const g = groupByStore(rowsOf(list), v, list);
    expect(g.noStore.items).toEqual([]);
    const main = of(g, mainStore(v)!);
    const bare = main.items.filter((i) => !i.line).map((i) => i.row.name);
    expect(bare.sort()).toEqual(["Kaviar", "Safran"]);
    // the subtotal counts priced rows only and says how many of the store's items that are (#718)
    const lines = v.stores.find((s) => s.name === main.store)!;
    expect(main.sum).toBe(lines.sum);
    expect(main.count).toEqual({ priced: lines.lines.length, of: lines.lines.length + 2 });
    expect([g.priced, g.open]).toEqual([3, 5]);
    // a store where every item has a price has no count
    expect(g.sections.filter((s) => s !== main).map((s) => s.count)).toEqual([undefined]);
  });

  it("counts the same items per store as the plan page, a substitute counted as priced (#718, #732)", () => {
    const sums = storeSums(v);
    const g = groupByStore(rowsOf(list), v, list);
    for (const s of g.sections)
      expect({ sum: s.sum, estimated: s.estimated, count: s.count }).toMatchObject(sums.get(s.store)!);
    const main = v.stores.find((x) => x.name === mainStore(v))!;
    const guessed: PlanView = {
      ...v,
      stores: v.stores.map((x) =>
        x === main ? { ...x, lines: x.lines.map((l, i) => (i === 0 ? { ...l, substitute: true } : l)) } : x,
      ),
    };
    const after = groupByStore(rowsOf(list), guessed, list).sections.find((s) => s.store === main.name)!;
    const of = g.sections.find((s) => s.store === main.name)!.count?.of ?? main.lines.length;
    expect(after.count).toEqual({ priced: main.lines.length, of });
    expect(after.estimated).toBe(true);
    expect(storeSums(guessed).get(main.name)).toEqual({ sum: after.sum, estimated: true, count: after.count });
  });

  it("counts an item once however many rows it is, an unpriced one too (#718)", () => {
    const rows = "- [ ] 1 l Milch\n- [ ] 1 l Milch\n- [ ] Kaviar\n- [ ] Kaviar\n";
    const view = plan(rows);
    const g = groupByStore(rowsOf(rows), view, rows);
    expect(g.sections.map((s) => [s.items.length, s.count])).toEqual([[4, { priced: 1, of: 2 }]]);
  });

  it("puts an item without a price into the store chosen for it by hand, and a priced item at the store chosen for it (#659)", () => {
    const pins = (rows: string[]) =>
      HEAD +
      ROWS +
      `\n\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n`;
    const other = v.stores.filter((s) => !s.nothingToBuy && s.name !== mainStore(v))[0].name;
    const note = pins([`| Kaviar | ${other} |  | buy here |`, `| Milch | Lidl |  | buy here |`]);
    const pinned = plan(list, note);
    expect(Object.values(pinned.pins).sort()).toEqual([other, "Lidl"].sort());
    const g = groupByStore(rowsOf(list), pinned, list);
    expect(g.noStore.items).toEqual([]);
    expect(of(g, other).items.some((i) => i.row.name === "Kaviar" && !i.line)).toBe(true);
    expect(of(g, mainStore(pinned)!).items.some((i) => i.row.name === "Kaviar")).toBe(other === mainStore(pinned));
    // Milch costs 0.99 at Aldi and 1.40 at Lidl: the row is at Lidl with Lidl's price
    const milch = g.sections
      .flatMap((s) => s.items.map((i) => ({ ...i, store: s.store })))
      .find((i) => i.row.name === "Milch")!;
    expect([milch.store, milch.line?.price]).toEqual(["Lidl", 1.4]);
    // the subtotal of a store counts the priced rows only
    expect(of(g, "Lidl").sum).toBe(pinned.stores.find((s) => s.name === "Lidl")!.sum);
    // a store with only unpriced rows shows no sum
    expect(of(g, other).items.every((i) => !i.line)).toBe(true);
    expect(of(g, other).sum).toBeUndefined();
  });

  it("ignores a store chosen by hand that is no stop of the plan", () => {
    const view = { ...v, pins: { 3: "Nowhere" } };
    const g = groupByStore(rowsOf(list), view, list);
    expect(of(g, mainStore(v)!).items.some((i) => i.row.name === "Kaviar")).toBe(true);
  });

  it("keeps the plain list when the plan has no stop", () => {
    const none = plan("- [ ] Kaviar\n- [ ] Safran\n");
    const g = groupByStore(rowsOf("- [ ] Kaviar\n- [ ] Safran\n"), none, "- [ ] Kaviar\n- [ ] Safran\n");
    expect(g.sections).toEqual([]);
    expect(names(g.noStore.items.map((i) => i.row))).toEqual(["Kaviar", "Safran"]);
  });
});

describe("planSummary, oldestSeen and isEstimate", () => {
  const list = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Kaviar\n";
  const v = plan(list);
  const g = groupByStore(rowsOf(list), v, list);
  it("names the stores of the sections, what their rows cost and how many open rows have a price", () => {
    const s = planSummary(v, 3);
    expect(s.stores).toEqual(g.sections.map((x) => x.store));
    expect(s.total).toBeCloseTo(2.18, 2);
    expect([s.priced, s.open]).toEqual([2, 3]);
  });
  it("says 'ca.' for any estimate the rows mark, an unchecked match too (one definition for the mark and the total)", () => {
    const line = v.stores[0].lines[0];
    const withLine = (l: typeof line): PlanView => ({ ...v, estimated: 0, stores: [{ ...v.stores[0], lines: [l] }] });
    expect(planSummary(withLine(line), 3).estimated).toBe(false);
    expect(planSummary(withLine({ ...line, unchecked: true }), 3).estimated).toBe(true);
    expect(planSummary(withLine({ ...line, substitute: true }), 3).estimated).toBe(true);
  });
  it("gives the oldest day a price of the store was seen", () => {
    const lidl = g.sections.find((s) => s.store === "Lidl")!;
    expect(oldestSeen(lidl.items)).toBe("2026-11-30");
    expect(oldestSeen([])).toBeUndefined();
  });
  it("marks guesses, not fixed prices, as estimates", () => {
    const line = v.stores[0].lines[0];
    expect(isEstimate(line)).toBe(false);
    expect(isEstimate({ ...line, substitute: true })).toBe(true);
    expect(isEstimate({ ...line, estimatedAll: 3 })).toBe(true);
  });
});
