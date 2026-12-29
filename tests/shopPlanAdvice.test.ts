// The short answer of the page "Shopping plan" (#647): the sentence, the one total and the parts of the full cost. The views come from the real planner
// (planInput, runPlan, planView), so the variants are the ones `variantList` really makes. Self-written notes.
import { afterEach, describe, expect, it } from "vitest";
import { adviceText, breakdown, headlineCount, headlineText, planAdvice, type PlanAdvice } from "../src/shopPlanAdvice";
import { setLanguage } from "../src/i18n";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView, type PlanView } from "../src/shopPlanView";
import { lineTotals } from "../src/shoppingByStore";

afterEach(() => setLanguage("en"));

const LIST = "# Shopping list\n\n- [ ] Milch\n- [ ] Brot\n- [ ] Mehl\n";
const HEAD = [
  "## Prices",
  "",
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
];
const row = (store: string, item: string, price: number) =>
  `| ${store} | ${item} |  | ${price} |  |  |  | 2026-11-20 | manual |`;
const notes = (names: string[], rows: string[]) =>
  `# Stores\n\n${names.map((n) => `## ${n}\n`).join("\n")}\n${[...HEAD, ...rows].join("\n")}\n`;
// Penny buys everything for 3,00; Kaufland is cheaper for bread: two stores 2,50, so the second store saves 0,50.
const SAVES_LITTLE = notes(
  ["Penny", "Kaufland"],
  [
    row("Penny", "Milch", 1),
    row("Penny", "Brot", 1),
    row("Penny", "Mehl", 1),
    row("Kaufland", "Milch", 1.5),
    row("Kaufland", "Brot", 0.5),
    row("Kaufland", "Mehl", 1.5),
  ],
);

interface Opts {
  minSaving?: number;
  maxStores?: number;
  storeCount?: number;
  mode?: "atMost" | "chosen";
  list?: string;
}
const view = (stores: string, o: Opts = {}): PlanView => {
  const input = planInput(o.list ?? LIST, stores);
  const settings = { perStoreCost: 0, perKm: 0, minSaving: o.minSaving ?? 1, maxStores: o.maxStores ?? 3 };
  const req = {
    today: "2026-12-01",
    mode: o.mode ?? ("atMost" as const),
    chosen: input.stores.map((s) => s.id),
    settings,
    ...(o.storeCount ? { storeCount: o.storeCount } : {}),
  };
  return planView(runPlan(input, req), input, req)!;
};
const say = (v: PlanView, mode: "atMost" | "chosen" = "atMost"): string => adviceText(planAdvice(v, mode)!);

describe("the sentence, coupled to the user's minimum saving per extra store", () => {
  it("the first selection is one store because two save less than the minimum: 'is enough ... save only'", () => {
    const v = view(SAVES_LITTLE, { minSaving: 1 });
    expect(v.variants.map((x) => [x.stores, x.selected])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(planAdvice(v, "atMost")).toEqual({ kind: "enough", n: 1, more: 2, saving: 0.5 });
    expect(say(v)).toBe("1 store is enough: 2 stores save only €0.50.");
    setLanguage("de");
    expect(say(v)).toBe("1 Laden reicht: 2 Läden sparen nur 0,50 €.");
  });

  it("with a minimum of 0 the cheapest variant is the pick, and the sentence says what it saves; no 'only'", () => {
    const v = view(SAVES_LITTLE, { minSaving: 0 });
    expect(say(v)).toBe("Penny and Kaufland: €0.50 cheaper than one store.");
    setLanguage("de");
    expect(say(v)).toBe("Penny und Kaufland: 0,50 € günstiger als ein Laden.");
  });

  it("a remembered variant with more stores than the minimum would pick is advice, with the way to change it", () => {
    const v = view(SAVES_LITTLE, { minSaving: 1, storeCount: 2 });
    expect(planAdvice(v, "atMost")).toEqual({ kind: "would", n: 1, more: 2, saving: 0.5 });
    expect(say(v)).toBe('1 store would be enough: 2 stores save only €0.50. Change it under "Other options".');
    setLanguage("de");
    expect(say(v)).toBe("1 Laden würde reichen: 2 Läden sparen nur 0,50 €. Unter „Andere Varianten“ umstellen.");
  });

  it("a remembered single store where the minimum would pick two says what two would save", () => {
    const v = view(SAVES_LITTLE, { minSaving: 0, storeCount: 1 });
    expect(planAdvice(v, "atMost")).toEqual({ kind: "dearer", n: 1, more: 2, saving: 0.5 });
    expect(say(v)).toBe('1 store: 2 stores would be €0.50 cheaper. Change it under "Other options".');
  });

  it("the minimum counts per extra store: with 0,50 both extra stores are worth it", () => {
    // 3 stores: Rewe is cheaper for the flour by 0,80 against the 2-store plan; with 0,50 per extra store both extra stores are worth it, with 1 only the first is not
    const three = notes(
      ["Penny", "Kaufland", "Rewe"],
      [
        row("Penny", "Milch", 1),
        row("Penny", "Brot", 1),
        row("Penny", "Mehl", 1),
        row("Kaufland", "Milch", 1.5),
        row("Kaufland", "Brot", 0.5),
        row("Kaufland", "Mehl", 1.5),
        row("Rewe", "Milch", 1.5),
        row("Rewe", "Brot", 1.5),
        row("Rewe", "Mehl", 0.2),
      ],
    );
    const v = view(three, { minSaving: 0.5 });
    const shown = v.variants.find((x) => x.selected)!;
    expect(shown.stores).toBe(3);
    expect(say(v)).toMatch(/^Penny, Kaufland,? and REWE: €1\.30 cheaper than one store\.$/);
  });
});

describe("no variants to compare: the reason is said", () => {
  it("only one store has prices for the list", () => {
    const v = view(notes(["Penny"], [row("Penny", "Milch", 1), row("Penny", "Brot", 1), row("Penny", "Mehl", 1)]));
    expect(v.variants).toEqual([]);
    expect(planAdvice(v, "atMost")).toMatchObject({ kind: "alone", why: "one" });
    expect(say(v)).toBe("Only Penny is an option for your list.");
    setLanguage("de");
    expect(say(v)).toBe("Nur Penny kommt für deine Liste in Frage.");
  });

  it("the user's limit is one store: the sentence does not claim there is nothing to compare", () => {
    const v = view(SAVES_LITTLE, { maxStores: 1 });
    expect(planAdvice(v, "atMost")).toMatchObject({ kind: "alone", why: "limit" });
    expect(say(v)).toBe("Everything at Penny: your limit is 1 store.");
  });

  it("a second store simply saves nothing (the planner offers no variant then)", () => {
    const dear = notes(
      ["Penny", "Kaufland"],
      [
        row("Penny", "Milch", 1),
        row("Penny", "Brot", 1),
        row("Penny", "Mehl", 1),
        row("Kaufland", "Milch", 2),
        row("Kaufland", "Brot", 2),
        row("Kaufland", "Mehl", 2),
      ],
    );
    const v = view(dear);
    expect(v.variants).toEqual([]);
    expect(v.search.counts).toBe(2);
    expect(planAdvice(v, "atMost")).toMatchObject({ kind: "alone", why: "nosaving" });
    expect(say(v)).toBe("Everything at Penny: a second store saves nothing.");
    setLanguage("de");
    expect(say(v)).toBe("Alles bei Penny: ein zweiter Laden spart nichts.");
  });

  it("the mode 'only these stores' names the stores", () => {
    const v = view(SAVES_LITTLE, { mode: "chosen" });
    expect(planAdvice(v, "chosen")).toEqual({ kind: "chosen", stores: ["Penny", "Kaufland"] } satisfies PlanAdvice);
    expect(say(v, "chosen")).toBe("You shop only at Penny and Kaufland.");
  });

  it("no store with anything to buy: no sentence", () => {
    const v = view(SAVES_LITTLE);
    expect(planAdvice({ ...v, stores: v.stores.map((s) => ({ ...s, nothingToBuy: true })) }, "atMost")).toBeNull();
  });
});

describe("variants that cover more items", () => {
  // Hand stores do not sell what they have no price for, so one store leaves an item out and two cover it.
  const HAND = notes(
    ["Wochenmarkt", "Hofladen"],
    [
      row("Wochenmarkt", "Milch", 1),
      row("Wochenmarkt", "Brot", 1),
      row("Hofladen", "Brot", 0.5),
      row("Hofladen", "Mehl", 0.7),
    ],
  );
  it("says what more stores cover, in the singular too", () => {
    const v = view(HAND, { minSaving: 0 });
    const a = planAdvice(v, "atMost")!;
    expect(a.kind).toBe("covers");
    expect(a).toMatchObject({ kind: "covers", covers: 1 });
    expect(say(v)).toBe("More stores cover 1 more item.");
    setLanguage("de");
    expect(say(v)).toBe("Mehr Läden decken 1 Artikel mehr ab.");
  });
});

describe("the one total is the plan total, as on the plan line of the list", () => {
  it("is the number that ranks the variants, with 'ca.' only for an estimate, and the count of items with a known price under it", () => {
    const v = view(SAVES_LITTLE);
    const t = lineTotals(v, new Set([0, 1, 2]));
    expect(t).toEqual({ total: v.shown, priced: 3, known: 3, real: 3, open: 3, estimated: false });
    expect(headlineText(t)).toBe("€3.00");
    expect(headlineCount(t)).toBe("3 of 3 items with a price");
    expect(headlineText({ ...t, estimated: true })).toBe("approx. €3.00");
    setLanguage("de");
    expect(headlineText({ ...t, estimated: true })).toBe("ca. 3,00\u00a0€");
    expect(headlineCount({ ...t, priced: 2 })).toBe("2 von 3 Artikeln mit Preis");
  });
});

describe("the parts of the full cost add up and each 'of which' is a subset of its line (#647)", () => {
  const fake = (o: Partial<PlanView>): PlanView =>
    ({
      priceSum: 0,
      total: 0,
      shown: 0,
      estimated: 0,
      boughtEstimated: 0,
      elsewhere: 0,
      storeCost: 0,
      travelCost: 0,
      travelCounted: true,
      ...o,
    }) as PlanView;

  it("the case of the report: 'of which estimated' 30,05 is larger than 'price unknown' 28,66 because it held the estimate inside the items too", () => {
    const b = breakdown(
      fake({ shown: 38.72, total: 10.06, priceSum: 10.06, estimated: 30.05, boughtEstimated: 1.39, fullRange: true }),
    );
    expect(b).toMatchObject({
      items: 10.06,
      itemsEstimated: 1.39,
      rest: 28.66,
      restKind: "unknown",
      restEstimated: 28.66,
    });
    expect(b.itemsEstimated).toBeLessThanOrEqual(b.items);
    expect(b.restEstimated + b.restElsewhere).toBeLessThanOrEqual(b.rest);
    expect(Math.round((b.items + b.rest + b.stores + b.travel) * 100)).toBe(Math.round(b.total * 100));
  });

  it("a real price of another store is its own part of the rest, never in the estimate", () => {
    const b = breakdown(fake({ shown: 20, total: 12, priceSum: 10, storeCost: 2, estimated: 3, elsewhere: 5 }));
    expect(b).toMatchObject({
      items: 10,
      rest: 8,
      restKind: "notBought",
      restEstimated: 3,
      restElsewhere: 5,
      stores: 2,
    });
    expect(b.restEstimated + b.restElsewhere).toBe(b.rest);
  });

  it("works in whole cents: floating point sums of the planner do not leave a cent over or short", () => {
    // 0.1 + 0.2 and 4.35 * 100 are the classic cases; every number is rounded once, then only added and subtracted
    const b = breakdown(
      fake({
        shown: 4.35 + 0.1 + 0.2,
        total: 0.1 + 0.2 + 4.35 - 4.35,
        priceSum: 0.1 + 0.2,
        estimated: 0.3,
        boughtEstimated: 0.1,
      }),
    );
    expect(b.items).toBe(0.3);
    expect(b.rest).toBe(4.35);
    expect(b.itemsEstimated).toBe(0.1);
    expect(b.restEstimated).toBe(0.2);
    expect(Math.round((b.items + b.rest) * 100)).toBe(Math.round(b.total * 100));
  });

  it("travel counts only when it is part of the total", () => {
    expect(breakdown(fake({ shown: 12, total: 12, priceSum: 10, travelCost: 2, travelCounted: true })).travel).toBe(2);
    expect(breakdown(fake({ shown: 10, total: 10, priceSum: 10, travelCost: 2, travelCounted: false })).travel).toBe(0);
  });

  it("on a real plan the plan total is the top number", () => {
    const v = view(SAVES_LITTLE, { minSaving: 0 });
    const b = breakdown(v);
    expect(b.total).toBe(lineTotals(v, new Set([0, 1, 2])).total);
    expect(b.items).toBe(v.priceSum);
  });
});
