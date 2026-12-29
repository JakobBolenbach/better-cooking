// @vitest-environment jsdom
// The usual price on the page "Shopping plan" (ADR 0016, owner decision P4 of 07.12.2026): where the total counts an item at the median of the regular prices,
// the page says so; a real price of another store that is no usual price (an offer) stays "not in this plan"; a chosen store with nothing to buy does not make
// the plan one of a full-range chain; hand stores keep a converted price of another store out of the total in the mode "Only these stores". Self-written notes.
import { describe, expect, it } from "vitest";
import { h, render } from "preact";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { Missing } from "../src/ui/shopPlanParts";
import { setLanguage } from "../src/i18n";

const PRICES = `## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
`;
const view = (stores: string, rows: string[], list: string, chosen?: string[], maxStores = 3, minSaving = 0) => {
  const input = planInput(list, `# Stores\n\n${stores}\n${PRICES}${rows.join("\n")}\n`);
  const req = {
    today: "2026-12-01",
    mode: chosen ? ("chosen" as const) : ("atMost" as const),
    chosen: chosen ?? [],
    settings: { perStoreCost: 0, perKm: 0, minSaving, maxStores },
  };
  return planView(runPlan(input, req), input, req)!;
};
const row = (store: string, item: string, price: string, amount = "", offer = false) =>
  `| ${store} | ${item} |  | ${price} | ${amount} | ${offer ? "2026-11-30" : ""} | ${offer ? "2026-12-06" : ""} | 2026-11-30 | manual |`;
const idOf = (name: string) => name.toLowerCase();
const text = (v: ReturnType<typeof view>) => {
  const root = document.createElement("div");
  render(h(Missing, { items: v.missing, fullRange: v.fullRange }), root);
  return (root.textContent ?? "").replace(/\u00a0/g, " ");
};

describe("a plan of a full-range chain", () => {
  it("counts an item without a price there at the usual price and says so", () => {
    setLanguage("de");
    const v = view(
      "## Lidl\n\n## Aldi\n",
      [row("Lidl", "Mehl", "1"), row("Aldi", "Milch", "0.80"), row("Aldi", "Mehl", "3")],
      "- [ ] Mehl\n- [ ] Milch\n",
      [idOf("Lidl")],
    );
    expect(v.fullRange).toBe(true);
    expect(v.missing).toEqual([{ name: "Milch", index: 1, usual: 0.8, elsewhere: { store: "Aldi", price: 0.8 } }]);
    expect([v.shown, v.estimated, v.elsewhere, v.missingLeftOut]).toEqual([1.8, 0.8, 0, 0]);
    expect(text(v)).toBe(
      "Ohne bekannten Preis in diesem Plan (1)Milch: Preis hier unbekannt, gezählt mit dem üblichen Preis 0,80 €",
    );
  });

  it("keeps an offer of another store (no comparison price) out of the estimate and counts it in the total (#732)", () => {
    setLanguage("en");
    const v = view(
      "## Lidl\n\n## Aldi\n",
      [row("Lidl", "Milch", "1"), row("Aldi", "Milch", "1"), row("Aldi", "Kaviar", "0.50", "1", true)],
      "- [ ] Milch\n- [ ] Kaviar\n",
      [idOf("Lidl")],
    );
    expect(v.fullRange).toBe(true);
    expect(v.missing).toEqual([{ name: "Kaviar", index: 1, elsewhere: { store: "Aldi", price: 0.5 } }]);
    // the expected cost: the milk and the caviar at the price of the other store, nothing estimated, nothing left out
    expect([v.shown, v.estimated, v.elsewhere, v.missingLeftOut]).toEqual([1.5, 0, 0.5, 0]);
    expect(text(v)).toContain("Kaviar: cheapest elsewhere: €0.50 at Aldi");
  });

  it("is no full-range plan when its full-range store is chosen but has nothing to buy", () => {
    const v = view(
      "## Hofladen\n\n## Lidl\n\n## Aldi\n",
      [row("Hofladen", "Milch", "1"), row("Aldi", "Brot", "2")],
      "- [ ] Milch\n- [ ] Brot\n",
      [idOf("Hofladen"), idOf("Lidl")],
    );
    expect(v.fullRange).toBeUndefined();
    expect(v.missing).toEqual([{ name: "Brot", index: 1, usual: 2, elsewhere: { store: "Aldi", price: 2 } }]);
    // one price only: the usual price is that price, so the store is named, on the line and on the row
    expect(text(v)).toContain("Aldi");
    expect(v.standIns[1]).toEqual({ price: 2, source: "elsewhere", from: "Aldi" });
    expect([v.shown, v.missingLeftOut]).toEqual([3, 0]);
  });
});

describe("a plan of hand stores", () => {
  it("names the usual price beside the cheapest one when they differ, as the number counts it", () => {
    setLanguage("de");
    const v = view(
      "## A\n\n## B\n\n## C\n\n## D\n",
      [row("A", "Milch", "1"), row("B", "Milch", "3"), row("C", "Brot", "1"), row("D", "Brot", "3")],
      "- [ ] Milch\n- [ ] Brot\n",
      undefined,
      2,
      3,
    );
    expect(v.variants.map((x) => [x.stores, x.total, x.selected])).toEqual([
      [1, 3, true],
      [2, 2, false],
    ]);
    expect(v.missing).toEqual([{ name: "Brot", index: 1, usual: 2, elsewhere: { store: "C", price: 1 } }]);
    // the usual price is an estimate, not the price of another store (#732)
    expect([v.shown, v.elsewhere, v.estimated]).toEqual([3, 0, 2]);
    expect(text(v)).toBe(
      "Nicht in diesem Plan (1)Brot: woanders am günstigsten 1,00 € bei C, gezählt mit dem üblichen Preis 2,00 €",
    );
  });

  it("counts a converted price of another store as an estimate in the mode Only these stores, and names the store that has it (#732)", () => {
    const v = view(
      "## Hofladen\n\n## Markt\n",
      [row("Hofladen", "Milch", "1", "1 l"), row("Markt", "Olivenöl", "3", "500 ml")],
      "- [ ] 1 l Milch\n- [ ] 2 EL Olivenöl\n",
      [idOf("Hofladen")],
    );
    expect(v.fullRange).toBeUndefined();
    expect(v.missing.find((m) => m.name === "Olivenöl")?.elsewhere).toBeTruthy();
    expect(v.standIns[1]).toMatchObject({ source: "elsewhere", from: "Markt", converted: true });
    expect([v.shown, v.estimated, v.elsewhere, v.missingLeftOut]).toEqual([4, 3, 0, 0]);
  });
});
