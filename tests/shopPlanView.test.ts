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
  return planView(
    runPlan(input, { today: "2026-12-01", mode, chosen, settings: { perStoreCost: 0, perKm: 0 } }),
    input,
  );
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

describe("planView", () => {
  const v = view(LIST, HEAD + ROWS)!;
  it("marks an offer with its end and the app-only mark, and an old regular price with the day it was seen", () => {
    const aldi = v.stores.find((s) => s.name === "Aldi")!;
    expect(aldi.lines[0]).toMatchObject({
      name: "Milch",
      price: 0.99,
      until: "2026-12-06",
      appOnly: true,
      offer: true,
    });
    const lidl = v.stores.find((s) => s.name === "Lidl")!;
    expect(lidl.lines[0]).toMatchObject({ name: "Mehl", old: true, oldSeen: "2026-06-02" });
    expect(aldi.lines[0].oldSeen).toBeUndefined();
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
