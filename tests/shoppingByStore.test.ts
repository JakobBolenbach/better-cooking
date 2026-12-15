// The shopping list by store (#646): a row finds the line of the plan by the planner's item key, whatever the rows look like; subtotals and prices are the
// plan's, nothing is priced again. Self-written data.
import { describe, expect, it } from "vitest";
import { planInput, plannerKeyOf, runPlan } from "../src/shopPlanItems";
import { planView, type PlanView } from "../src/shopPlanView";
import { readShoppingRows } from "../src/shoppingEdit";
import { readItemLine } from "../src/shopping";
import { groupByStore, isEstimate, planSummary } from "../src/shoppingByStore";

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

describe("plannerKeyOf", () => {
  const key = (line: string) => plannerKeyOf(readItemLine(line)!);
  it("is the key of the planner's item, so spellings of one ingredient meet", () => {
    expect(key("- [ ] 1 l Milch")).toBe(key("- [ ] 200 ml Milch, kalt"));
    expect(key("- [ ] 1 Zwiebel")).toBe(key("- [ ] 2 gehackte Zwiebeln"));
    expect(key("- [ ] 1 l Milch")).not.toBe(key("- [ ] 1 kg Mehl"));
  });
  it("is nothing for a line the plan leaves out (water of a recipe), and the egg for parts of eggs", () => {
    expect(key("- [ ] 500 ml Wasser · Suppe")).toBeUndefined();
    expect(key("- [ ] 2 Eigelb · Creme")).toBe(key("- [ ] 6 Eier"));
  });
});

describe("groupByStore", () => {
  const list = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Kaviar\n- [x] 1 Brot\n";
  const v = plan(list);

  it("puts a row under the store that sells it with the plan's line, and a row nobody prices last", () => {
    const by = groupByStore(rowsOf(list), v);
    expect(by.sections.map((s) => s.store)).toEqual(v.stores.filter((s) => !s.nothingToBuy).map((s) => s.name));
    const milch = by.sections.flatMap((s) => s.items).find((i) => i.row.name === "Milch")!;
    expect(milch.line.price).toBe(0.99);
    expect(milch.included).toBe(false);
    expect(names(by.unpriced)).toEqual(["Kaviar"]);
    expect([by.priced, by.open]).toEqual([2, 3]);
  });

  it("takes the subtotal of the plan, and the sum of the shown rows when the list is filtered", () => {
    const all = groupByStore(rowsOf(list), v);
    for (const s of all.sections) expect(s.sum).toBe(v.stores.find((x) => x.name === s.store)!.sum);
    const part = groupByStore(rowsOf(list).slice(0, 1), v, true);
    expect(part.sections).toHaveLength(1);
    expect(part.sections[0].sum).toBe(0.99);
  });

  it("leaves checked rows to the caller and counts only the rows given", () => {
    expect(groupByStore([], v)).toEqual({ sections: [], unpriced: [], priced: 0, open: 0 });
  });

  it("matches robustly: several rows of one item share its line, the first carries the price", () => {
    const two = "- [ ] 1 l Milch · Kuchen\n- [ ] 500 ml Milch, kalt · Suppe\n- [ ] 1 kg Mehl\n";
    const by = groupByStore(rowsOf(two), plan(two));
    const milk = by.sections.flatMap((s) => s.items).filter((i) => i.row.name.startsWith("Milch"));
    expect(milk).toHaveLength(2);
    expect(milk.map((i) => i.included)).toEqual([false, true]);
    expect(milk[0].line).toBe(milk[1].line);
    expect(by.unpriced).toEqual([]);
    expect([by.priced, by.open]).toEqual([3, 3]);
  });

  it("matches a row the plan merged under another name (parts of eggs)", () => {
    const eggs = "- [ ] 2 Eigelb · Creme\n- [ ] 4 Eier\n";
    const by = groupByStore(rowsOf(eggs), plan(eggs));
    expect(by.unpriced).toEqual([]);
    expect(by.sections.flatMap((s) => s.items).map((i) => i.included)).toEqual([false, true]);
  });

  it("orders the rows of a store in the walk through it, not in the order of the note", () => {
    const mixed = "- [ ] 1 kg Mehl\n- [ ] 1 l Milch\n- [ ] 10 Eier\n";
    const lidl = groupByStore(rowsOf(mixed), plan(mixed, HEAD + ROWS.replace("0.99", "1.99"))).sections[0];
    const order = names(lidl.items.map((i) => i.row));
    expect(order).toHaveLength(3);
    expect(order.indexOf("Milch")).toBeLessThan(order.indexOf("Mehl"));
  });

  it("gives every row of a list without a plan nowhere to go", () => {
    const none = groupByStore(rowsOf("- [ ] Kaviar\n"), plan("- [ ] Kaviar\n- [ ] 1 l Milch\n"));
    expect(names(none.unpriced)).toEqual(["Kaviar"]);
  });
});

describe("planSummary and isEstimate", () => {
  const list = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] Kaviar\n";
  const v = plan(list);
  it("names the stores that sell something, the plan's total and the rows with a price", () => {
    const s = planSummary(v, groupByStore(rowsOf(list), v));
    expect(s.stores.sort()).toEqual(
      v.stores
        .filter((x) => !x.nothingToBuy)
        .map((x) => x.name)
        .sort(),
    );
    expect(s.total).toBe(v.shown);
    expect([s.priced, s.open]).toEqual([2, 3]);
  });
  it("marks guesses, not fixed prices, as estimates", () => {
    const line = v.stores[0].lines[0];
    expect(isEstimate(line)).toBe(false);
    expect(isEstimate({ ...line, substitute: true })).toBe(true);
    expect(isEstimate({ ...line, estimatedAll: 3 })).toBe(true);
  });
});
