// Stores chosen by hand, made visible (#690): the reason a store is in the plan, the extra way, the way back to "Automatic", the sentence of a plan without any real price, the sheet of
// an item without a price at the plan's store, and a choice for a store the planner may not use. The plans come from the real planner; positions and notes are self-written.
import { afterEach, describe, expect, it } from "vitest";
import { editItemPin } from "../src/itemStorePins";
import { setLanguage } from "../src/i18n";
import { adviceText, planAdvice } from "../src/shopPlanAdvice";
import { extraText, reasonText, withoutChoices } from "../src/shopPlanChoice";
import { planInput, runPlan, type PlanInput } from "../src/shopPlanItems";
import { planView, type PlanView } from "../src/shopPlanView";
import { noPriceNote } from "../src/ui/buyAt";
import { unpinWriter } from "../src/ui/pinWriter";
import type { StoresEdit } from "../src/storesEdit";

afterEach(() => setLanguage("en"));

const HOME = { lat: 50, lng: 8 };
const AT = { Near: { lat: 50.01, lng: 8 }, Far: { lat: 50.1, lng: 8 } } as Record<string, { lat: number; lng: number }>;
const HEAD = [
  "# Stores",
  "",
  "## Near",
  "## Far",
  "",
  "## Prices",
  "",
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
];
const row = (store: string, item: string, price: number) =>
  `| ${store} | ${item} |  | ${price} |  |  |  | 2026-11-20 | manual |`;
const PIN = (item: string, store: string) => [
  "",
  "## Product choices",
  "",
  "| Item | Store | Product | Choice |",
  "| --- | --- | --- | --- |",
  `| ${item} | ${store} |  | buy here |`,
];
const LIST = "# Shopping list\n\n- [ ] Milch\n- [ ] Brot\n- [ ] Knoblauch\n";
const REQ = {
  today: "2026-12-01",
  mode: "atMost" as const,
  chosen: [] as string[],
  settings: { perKm: 0, perStoreCost: 0, minSaving: 0 },
};

/** The input of the notes with positions (the tour needs them); the run of the page: the plan and, with a choice, the plan without it. */
function page(rows: string[], pin?: [string, string], extra: string[] = []): { view: PlanView; input: PlanInput } {
  const text = [...HEAD, ...rows, ...(pin ? PIN(pin[0], pin[1]) : []), ...extra].join("\n") + "\n";
  const base = planInput(LIST, text);
  const input: PlanInput = {
    ...base,
    home: HOME,
    stores: base.stores.map((s) => ({ ...s, at: AT[s.name], stop: { name: s.name } })),
  };
  const free = withoutChoices(input);
  const view = planView(runPlan(input, REQ), input, { ...REQ, ...(free ? { without: runPlan(free, REQ) } : {}) });
  return { view: view as PlanView, input };
}
const PRICES = [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Far", "Milch", 5)];

describe("the reason a store is in the plan", () => {
  it("names the store, the item and the longer way when the chosen store alone brings it in", () => {
    const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)], ["Knoblauch", "Far"]);
    const names = view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name);
    expect(names).toContain("Far");
    expect(view.choice?.reasons).toEqual([{ store: "Far", items: [{ item: 2, name: "Knoblauch" }] }]);
    expect(view.choice?.extra?.km).toBeGreaterThan(10);
    const r = (view.choice?.reasons ?? [])[0];
    expect(reasonText(r)).toBe("Far is in the plan because you want to buy Knoblauch there.");
    expect(extraText(view.choice?.extra as never, false)).toMatch(
      /^That makes the way about \d+(\.\d)? km and \d+–\d+ min longer\.$/,
    );
  });
  it("says it in German with 'und N weitere' for several items", () => {
    setLanguage("de");
    expect(
      reasonText({
        store: "Penny",
        items: [
          { item: 0, name: "Knoblauch" },
          { item: 1, name: "Brot" },
          { item: 2, name: "Milch" },
        ],
      }),
    ).toBe("Penny ist dabei, weil du Knoblauch und 2 weitere dort kaufen willst.");
  });
  it("gives no reason when the plan would visit the chosen store anyway", () => {
    const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)], ["Knoblauch", "Near"]);
    expect(view.choice).toBeUndefined();
  });
  it("gives nothing without a choice by hand", () => {
    expect(page(PRICES).view.choice).toBeUndefined();
  });
  it("leaves out the extra way when a store has no position", () => {
    const text = [...HEAD, ...PRICES, row("Near", "Knoblauch", 0.5), ...PIN("Knoblauch", "Far")].join("\n") + "\n";
    const base = planInput(LIST, text);
    const input: PlanInput = {
      ...base,
      home: HOME,
      stores: base.stores.map((s) => (s.name === "Near" ? { ...s, at: AT.Near, stop: { name: "Near" } } : s)),
    };
    const free = withoutChoices(input) as PlanInput;
    const view = planView(runPlan(input, REQ), input, { ...REQ, without: runPlan(free, REQ) }) as PlanView;
    expect(view.choice?.reasons[0]?.store).toBe("Far");
    expect(view.choice?.extra).toBeUndefined();
  });
});

describe("a choice for a store the planner may not use", () => {
  it("is shown as not taking effect and does not change the plan", () => {
    const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)], ["Knoblauch", "Nowhere"]);
    expect(view.choice?.reasons).toEqual([]);
    expect(view.choice?.ineffective).toEqual([{ item: 2, name: "Knoblauch", store: "Nowhere" }]);
    const plain = page([...PRICES, row("Near", "Knoblauch", 0.5)]).view;
    expect(view.stores.map((s) => s.name)).toEqual(plain.stores.map((s) => s.name));
    expect(view.pins).toEqual({});
  });
});

describe("the way back", () => {
  it("takes the choices back one write after the other, each with the store the page saw", async () => {
    const seen: string[] = [];
    const onEdit = (e: StoresEdit) => {
      seen.push(JSON.stringify(e));
      return new Promise((done) => setTimeout(done, e.kind === "pin" && e.edit.item === "Knoblauch" ? 5 : 0));
    };
    unpinWriter(onEdit)?.([
      { item: "Knoblauch", store: "Far" },
      { item: "Brot", store: "Far" },
    ]);
    await new Promise((done) => setTimeout(done, 30));
    expect(seen).toEqual([
      '{"kind":"pin","edit":{"kind":"remove","item":"Knoblauch","store":"Far"}}',
      '{"kind":"pin","edit":{"kind":"remove","item":"Brot","store":"Far"}}',
    ]);
    expect(unpinWriter(undefined)).toBeUndefined();
  });
  it("writes 'Automatic': the row is gone and the plan without the choice follows", () => {
    const text = [...HEAD, ...PRICES, row("Near", "Knoblauch", 0.5), ...PIN("Knoblauch", "Far")].join("\n") + "\n";
    const back = editItemPin(text, { kind: "remove", item: "Knoblauch", store: "Far" }, "en").text;
    expect(back).not.toContain("buy here");
    const input = planInput(LIST, back);
    expect(input.items.some((it) => it.pin)).toBe(false);
  });
});

describe("a plan without any real price", () => {
  const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)]);
  it("does not claim that one store suffices", () => {
    expect(adviceText(planAdvice(view, "atMost") as never)).toMatch(/suffice|enough|save/);
    const none = planAdvice(view, "atMost", { priced: 0, open: 3 });
    expect(none?.kind).toBe("noprices");
    expect(adviceText(none as never)).toBe("No prices yet: the plan only estimates. Shopping at Near.");
    setLanguage("de");
    expect(adviceText(none as never)).toBe("Noch keine Preise: Der Plan schätzt nur. Einkauf bei Near.");
  });
  it("keeps the normal sentence when some item has a price", () => {
    expect(planAdvice(view, "atMost", { priced: 3, open: 3 })?.kind).not.toBe("noprices");
  });
});

describe("the sheet of an item without a price at the plan's store", () => {
  it("names the store, the cheapest other store and why the store is in the plan", () => {
    const { view } = page([...PRICES, row("Near", "Knoblauch", 0.5)], ["Knoblauch", "Far"]);
    // Knoblauch is chosen at Far, which has no price for it: it has no line there.
    expect(noPriceNote(view, 2)).toBe(
      "No price at Far. Near would have €0.50. Far is in the plan because you want to buy Knoblauch there.",
    );
  });
  it("says only that the store has no price when no other store has one", () => {
    const { view } = page(PRICES, ["Knoblauch", "Far"]);
    expect(noPriceNote(view, 2)).toBe("No price at Far. Far is in the plan because you want to buy Knoblauch there.");
  });
  it("names no reason and no contradiction for an item that is not chosen", () => {
    const { view } = page(PRICES);
    const note = noPriceNote(view, 2);
    expect(note).toBe("No price at Near. No price is known for this item.");
    expect(note).not.toContain("in this plan");
  });
});
