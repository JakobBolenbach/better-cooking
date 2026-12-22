// Self-written fixture of the tests of stores chosen by hand (#690): two stores with positions, notes with a choice by hand, and the run of the page (the plan and the plan without the choices).
import { planInput, type PlanInput } from "../src/shopPlanItems";
import { runPlans } from "../src/shopPlanChoice";
import { planView, type PlanView } from "../src/shopPlanView";
import { lineTotals, type LineTotals } from "../src/shoppingByStore";

export const HOME = { lat: 50, lng: 8 };
export const AT = { Near: { lat: 50.01, lng: 8 }, Far: { lat: 50.1, lng: 8 } } as Record<
  string,
  { lat: number; lng: number }
>;
export const HEAD = [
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
export const row = (store: string, item: string, price: number): string =>
  `| ${store} | ${item} |  | ${price} |  |  |  | 2026-11-20 | manual |`;
export const PIN = (...pins: [string, string][]): string[] => [
  "",
  "## Product choices",
  "",
  "| Item | Store | Product | Choice |",
  "| --- | --- | --- | --- |",
  ...pins.map(([item, store]) => `| ${item} | ${store} |  | buy here |`),
];
export const LIST = "# Shopping list\n\n- [ ] Milch\n- [ ] Brot\n- [ ] Knoblauch\n";
export const REQ = {
  today: "2026-12-01",
  mode: "atMost" as const,
  chosen: [] as string[],
  settings: { perKm: 0, perStoreCost: 0, minSaving: 0, maxStores: 3 },
};

export interface Page {
  view: PlanView;
  input: PlanInput;
  totals: LineTotals;
}

/** The input of the notes with positions (the tour needs them) and the run of the page: the plan and, with a choice, the plan without it. */
export function page(
  rows: string[],
  pins: [string, string][] = [],
  /** `cut`: the comparison run is told to be unreliable (what `runPlans` says when its stop choice hit the cap or not every combination was checked). */
  o: { list?: string; settings?: Partial<typeof REQ.settings>; evaluations?: number; cut?: true } = {},
): Page {
  const text = [...HEAD, ...rows, ...(pins.length ? PIN(...pins) : [])].join("\n") + "\n";
  const base = planInput(o.list ?? LIST, text);
  const input: PlanInput = {
    ...base,
    home: HOME,
    stores: base.stores.map((s) => ({ ...s, at: AT[s.name], stop: { name: s.name } })),
  };
  const req = { ...REQ, settings: { ...REQ.settings, ...o.settings } };
  const { result, without, cut: found } = runPlans(input, req, true, o.evaluations);
  const cut = found ?? o.cut;
  const view = planView(result, input, {
    ...req,
    ...(without ? { without } : {}),
    ...(cut ? { cut } : {}),
  }) as PlanView;
  return { view, input, totals: lineTotals(view, new Set(input.items.map((_, i) => i))) };
}

export const PRICES = [row("Near", "Milch", 1), row("Near", "Brot", 1), row("Far", "Milch", 5)];
/** The owner's case: one item chosen at a store that has no prices, other stores with prices, a store cost that keeps the plan at the chosen store alone. */
export const OWNER = (): Page =>
  page([row("Near", "Milch", 1), row("Near", "Brot", 1), row("Near", "Knoblauch", 1)], [["Knoblauch", "Far"]], {
    settings: { perStoreCost: 100, perKm: 0.3 },
  });
