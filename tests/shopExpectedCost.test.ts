// What the shopping costs (#732): every sum holds the real prices and the estimates, the count leaves out only items with no price at all. Self-written data.
import { describe, expect, it } from "vitest";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { listItems, planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { readShoppingRows } from "../src/shoppingEdit";
import { setLanguage } from "../src/i18n";
import { noPriceNote } from "../src/ui/buyAt";
import { missingText } from "../src/ui/shopPlanParts";
import { groupByStore, planSummary, rowItems, storeSums } from "../src/shoppingByStore";

const TODAY = "2026-12-02";
const reg = (product: string, price: number, amount: string): PriceCatalog["regular"][number] => ({
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  id: product,
  page: "",
});
const REFERENCE = formatCatalog(
  {
    header: {
      chain: "aldi-nord",
      format: "chain",
      fetched: "2026-12-01T10:00",
      week: { from: "2026-11-30", until: "2026-12-06" },
      sources: [],
      misses: [],
    },
    offers: [],
    regular: [reg("Weizenmehl", 0.79, "1 kg")],
  },
  "Aldi Nord",
  "en",
);
const STORES = `# Stores

## Lidl
- Distance: 2 km

## Aldi
- Distance: 3 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milch |  | 1.40 | 1 l |  |  | 2026-11-30 | manual |
| Aldi | Eier |  | 2.50 | 10 |  |  | 2026-11-30 | manual |
`;
const LIST = "- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n- [ ] 10 Eier\n- [ ] Kaviar\n";

function setup(o: { chosen?: string[]; reference?: boolean; max?: number; rows?: string } = {}) {
  const list = LIST;
  const input = planInput(list, STORES + (o.rows ?? ""), {
    catalogs: o.reference === false ? {} : { "aldi-nord": REFERENCE },
    today: TODAY,
  });
  const req = {
    today: TODAY,
    mode: o.chosen ? ("chosen" as const) : ("atMost" as const),
    chosen: input.stores.filter((s) => o.chosen?.includes(s.name)).map((s) => s.id),
    settings: { perStoreCost: 0, perKm: 0, minSaving: 0, ...(o.max ? { maxStores: o.max } : {}) },
  };
  const result = runPlan(input, req);
  const view = planView(result, input, req)!;
  const rows = readShoppingRows(list).filter((r) => !r.checked);
  return { result, view, by: groupByStore(rows, view, rowItems(listItems(list))), n: input.items.length };
}
const items = (s: ReturnType<typeof setup>) => s.by.sections.flatMap((x) => x.items);

describe("the expected cost (#732)", () => {
  it("counts a reference price in the store's sum and shows it on the row", () => {
    const s = setup();
    const mehl = items(s).find((i) => i.row.name === "Mehl")!;
    expect(mehl.line).toBeUndefined();
    expect(mehl.standIn).toEqual({ price: 0.79, source: "reference", from: "Aldi Nord" });
    const at = s.by.sections.find((x) => x.items.includes(mehl))!;
    expect(at.estimated).toBe(true);
    expect(s.by.sections.reduce((t, x) => t + (x.sum ?? 0), 0)).toBeCloseTo(s.view.shown, 2);
    expect(s.view.shown).toBeCloseTo(1.4 + 2.5 + 0.79, 2);
  });

  it("counts only an item with no price at all as missing, on the list, the plan line and the plan page", () => {
    const s = setup();
    const summary = planSummary(s.view, s.n);
    expect([summary.priced, summary.open, summary.estimated]).toEqual([3, 4, true]);
    expect(summary.total).toBe(s.view.shown);
    const sums = storeSums(s.view);
    for (const x of s.by.sections)
      expect(sums.get(x.store)).toMatchObject({ sum: x.sum, estimated: !!x.estimated, count: x.count });
    const counts = s.by.sections.flatMap((x) => (x.count ? [x.count] : []));
    expect(counts).toHaveLength(1);
    expect(counts[0].of - counts[0].priced).toBe(1);
  });

  it("counts a price of a store outside the plan where no variant is offered", () => {
    const s = setup({ chosen: ["Lidl"] });
    expect(s.view.variants).toEqual([]);
    const eier = items(s).find((i) => i.row.name === "Eier")!;
    expect(eier.standIn).toEqual({ price: 2.5, source: "usual", from: undefined });
    expect(s.by.sections[0].sum).toBeCloseTo(1.4 + 2.5 + 0.79, 2);
    expect(s.view.shown).toBeCloseTo(1.4 + 2.5 + 0.79, 2);
    expect(s.view.missingLeftOut).toBe(1);
  });

  it("ranks the stores and variants the same with and without reference prices (ADR 0012 D9)", () => {
    const pick = (s: ReturnType<typeof setup>) => ({
      stores: s.view.stores.filter((x) => !x.nothingToBuy).map((x) => x.name),
      variants: s.view.variants.map((v) => [v.stores, v.selected]),
      plans: s.result.byStoreCount.map((p) => p?.stores.map((x) => x.name)),
    });
    for (const max of [1, 2]) expect(pick(setup({ max }))).toEqual(pick(setup({ max, reference: false })));
  });

  it("shows on the chip of the shown variant the number of the plan", () => {
    const s = setup({ max: 2, rows: "| Lidl | Eier |  | 3.20 | 10 |  |  | 2026-11-30 | manual |\n" });
    const shown = s.view.variants.find((v) => v.selected);
    expect(shown?.total).toBe(s.view.shown);
    expect(s.view.variants.length).toBeGreaterThan(1);
    expect(s.view.variants.every((v) => v.approx)).toBe(true);
  });
});

describe("the one exception to D9 (ADR 0016, choice 4)", () => {
  // Lidl has nothing but an offer on flour, with no regular price anywhere: a reference price gives it something to compare with.
  const only = `# Stores

## Aldi
- Distance: 3 km

## Lidl
- Distance: 2 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Aldi | Milch |  | 1.40 | 1 l |  |  | 2026-11-30 | manual |
| Lidl | Mehl |  | 0.50 | 1 kg | 2026-11-30 | 2026-12-06 | 2026-11-30 | manual |
`;
  const stops = (reference: boolean) => {
    const input = planInput("- [ ] 1 l Milch\n- [ ] 1 kg Mehl\n", only, {
      catalogs: reference ? { "aldi-nord": REFERENCE } : {},
      today: TODAY,
    });
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0, perKm: 0, minSaving: 0 } };
    const view = planView(runPlan(input, req), input, req)!;
    return view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name);
  };

  it("lets an offer without a comparison price change the stores once a reference price gives it one", () => {
    expect(stops(false)).toEqual(["Aldi"]);
    expect(stops(true)).toEqual(["Lidl"]);
  });
});

describe("the usual price where only hand stores are planned", () => {
  const hand = `# Stores

## Hofladen

## Kiosk

## Markt

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hofladen | Milch |  | 1.40 | 1 l |  |  | 2026-11-30 | manual |
| Kiosk | Eier |  | 2.00 | 10 |  |  | 2026-11-30 | manual |
| Markt | Eier |  | 4.00 | 10 |  |  | 2026-11-30 | manual |
`;
  it("is named in the missing line, the row and the sheet with the amount the total counts", () => {
    setLanguage("en");
    const list = "- [ ] 1 l Milch\n- [ ] 10 Eier\n";
    const input = planInput(list, hand, { catalogs: {}, today: TODAY });
    const req = {
      today: TODAY,
      mode: "chosen" as const,
      chosen: input.stores.filter((s) => s.name === "Hofladen").map((s) => s.id),
      settings: { perStoreCost: 0, perKm: 0, minSaving: 0 },
    };
    const view = planView(runPlan(input, req), input, req)!;
    expect([view.fullRange, view.variants.length]).toEqual([undefined, 0]);
    const eier = view.missing.find((m) => m.name === "Eier")!;
    expect(view.standIns[eier.index]).toEqual({ price: 3, source: "usual", from: undefined });
    expect(view.shown).toBeCloseTo(4.4, 2);
    expect(missingText(eier)).toContain("€3.00");
    expect(noPriceNote(view, eier.index)).toContain("Counted with: usual price, approx. €3.00.");
  });
});
