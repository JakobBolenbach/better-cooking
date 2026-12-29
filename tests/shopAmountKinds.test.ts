// One rule for every amount the plan counts but does not buy (#732): an estimate (reference, substitute, usual price) or the price of another store. The
// breakdown, the variant chips, the lines under a store, "Real prices for n" and the sheet agree. Self-written data.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../src/i18n";
import type { PriceCatalog } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { breakdown } from "../src/shopPlanAdvice";
import { sheetNoPrice } from "../src/shopPlanChoice";
import { listItems, planInput, runPlan } from "../src/shopPlanItems";
import { planView, type PlanView } from "../src/shopPlanView";
import { isOtherStorePrice, standInPrices } from "../src/shopStandIns";
import { standIns } from "../src/shopVariants";
import { readShoppingRows } from "../src/shoppingEdit";
import { groupByStore, lineTotals, rowItems, storeSums } from "../src/shoppingByStore";
import { autoOf } from "../src/ui/buyAt";
import { variantDetail } from "../src/ui/shopPlanVariants";

afterEach(() => setLanguage("en"));

const TODAY = "2026-12-02";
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
    regular: [
      {
        product: "Weizenmehl",
        brand: "",
        price: 0.79,
        amount: "1 kg",
        unitPrice: "",
        seen: "2026-12-01",
        kind: "regular",
        id: "Weizenmehl",
        page: "",
      } satisfies PriceCatalog["regular"][number],
    ],
  },
  "Aldi Nord",
  "en",
);
const table = (rows: string[]) =>
  `## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n${rows
    .map((r) => `| ${r} |  |  | 2026-11-30 | manual |`)
    .join("\n")}\n`;
const STORES = `# Stores\n\n## Hofladen\n\n## Kiosk\n\n## Markt\n\n`;

function plan(o: { list: string; rows: string[]; chosen: string[]; extra?: string }) {
  const stores = STORES + table(o.rows) + (o.extra ?? "");
  const input = planInput(o.list, stores, { catalogs: { "aldi-nord": REFERENCE }, today: TODAY });
  const req = {
    today: TODAY,
    mode: "chosen" as const,
    chosen: input.stores.filter((s) => o.chosen.includes(s.name)).map((s) => s.id),
    settings: { perStoreCost: 0, perKm: 0, minSaving: 0 },
  };
  const result = runPlan(input, req);
  const view = planView(result, input, req)!;
  const rows = readShoppingRows(o.list).filter((r) => !r.checked);
  const all = new Set(input.items.map((_, i) => i));
  return { result, view, all, by: groupByStore(rows, view, rowItems(listItems(o.list))) };
}

const MIXED = {
  list: "- [ ] 1 l Milch\n- [ ] 10 Eier\n- [ ] 1 Gurke\n- [ ] 200 g Zwiebeln\n- [ ] 1 kg Mehl\n",
  rows: [
    "Hofladen | Milch |  | 1.40 | 1 l",
    "Kiosk | Eier |  | 2.00 | 10",
    "Markt | Eier |  | 4.00 | 10",
    "Kiosk | Gurke |  | 0.90 | 1",
    "Kiosk | Zwiebeln |  | 0.30 | 1",
  ],
  chosen: ["Hofladen"],
};

describe("one rule for estimates and prices of other stores (#732)", () => {
  it("gives the breakdown, the lines under the stores and the count of real prices the same split", () => {
    const s = plan(MIXED);
    const sources = Object.values(s.view.standIns)
      .map((x) => `${x.source}${x.converted ? " converted" : ""}`)
      .sort();
    // the onions are a price per piece turned into a weight: an estimate (ADR 0016, P2), though the row names the store
    expect(sources).toEqual(["elsewhere", "elsewhere converted", "reference", "usual"]);
    const added = [...storeSums(s.view).values()].flatMap((x) => (x.added ? [x.added] : []));
    const b = breakdown(s.view);
    expect(added.reduce((t, a) => t + (a.estimated?.sum ?? 0), 0)).toBeCloseTo(b.restEstimated, 2);
    expect(added.reduce((t, a) => t + (a.elsewhere?.sum ?? 0), 0)).toBeCloseTo(b.restElsewhere, 2);
    const onions = s.view.standIns[s.view.itemNames.indexOf("Zwiebeln")].price;
    expect(b.restEstimated).toBeCloseTo(3 + 0.79 + onions, 2);
    expect(b.restElsewhereAt).toEqual({ items: 1, stores: ["Kiosk"] });
    expect(lineTotals(s.view, s.all).real).toBe(2);
  });

  it("counts real prices only for the items asked for", () => {
    const s = plan(MIXED);
    const milk = s.view.itemNames.indexOf("Milch");
    expect(lineTotals(s.view, new Set([milk])).real).toBe(1);
  });

  it("splits the number of every variant the same way", () => {
    const s = plan(MIXED);
    for (const p of [s.result.best, ...s.result.byStoreCount]) {
      if (!p) continue;
      const named = Object.values(standInPrices(p.missing, new Map(), p.fullRange));
      const other = named.filter(isOtherStorePrice).reduce((t, x) => t + x.price, 0);
      expect(standIns(p).elsewhere).toBeCloseTo(other, 2);
    }
  });

  it("words the price of another store on a chip as under a store", () => {
    const v = { stores: 1, total: 5, elsewhere: 2, plan: null as never, selected: true };
    setLanguage("de");
    expect(variantDetail({ ...v, elsewhereAt: { items: 1, stores: ["Kaufland"] } })).toBe(
      "davon 2,00\u00a0€ mit Preis bei Kaufland",
    );
    expect(variantDetail({ ...v, elsewhereAt: { items: 2, stores: ["Kaufland", "Penny"] } })).toBe(
      "davon 2,00\u00a0€ mit Preisen bei Kaufland und Penny",
    );
    setLanguage("en");
    expect(variantDetail({ ...v, elsewhereAt: { items: 1, stores: ["Kaufland"] } })).toBe(
      "of which €2.00 at the price of Kaufland",
    );
  });
});

describe("an item without a price and a store visited for chosen items only (#732)", () => {
  it("is not put into that store, so the row and the sheet agree", () => {
    const s = plan({
      list: "- [ ] 1 l Milch\n- [ ] 10 Eier\n",
      rows: ["Kiosk | Milch |  | 1.40 | 1 l", "Markt | Eier |  | 4.00 | 10"],
      chosen: ["Hofladen"],
      extra:
        "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Kiosk |  | buy here |\n",
    });
    expect(s.view.stores.filter((x) => !x.nothingToBuy).map((x) => [x.name, x.pinOnly])).toEqual([["Kiosk", true]]);
    expect(s.by.sections.flatMap((x) => x.items.map((i) => i.row.name))).toEqual(["Milch"]);
    expect(s.by.noStore.items.map((i) => [i.row.name, i.standIn?.price])).toEqual([["Eier", 4]]);
    expect(autoOf(s.view, s.view.itemNames.indexOf("Eier"))).toBeUndefined();
    expect(storeSums(s.view).get("Kiosk")?.added).toBeUndefined();
  });
});

describe("a plan without a stop (#732)", () => {
  it("shows the reference prices of its rows and sums them", () => {
    const s = plan({ list: "- [ ] 1 kg Mehl\n- [ ] Kaviar\n", rows: [], chosen: [] });
    expect(s.by.sections).toEqual([]);
    expect(s.by.noStore.items.map((i) => [i.row.name, i.standIn?.source])).toEqual([
      ["Mehl", "reference"],
      ["Kaviar", undefined],
    ]);
    expect(s.by.noStore).toMatchObject({ sum: 0.79, estimated: true, count: { priced: 1, of: 2 } });
    expect(s.view.shown).toBeCloseTo(0.79, 2);
  });
});

describe("the sheet says one amount once (#732)", () => {
  const view = { storePrices: [{ Kaufland: { price: 1.19 } }], pins: {} } as unknown as PlanView;
  const counted = (source: "usual" | "reference", price: number) => ({
    text: `ca. ${price}`,
    small: source,
    source,
    price,
  });

  it("drops the other store's price where it is the usual price counted", () => {
    setLanguage("en");
    expect(sheetNoPrice(view, 0, "Penny", false, counted("usual", 1.19))).not.toContain("Kaufland");
    expect(sheetNoPrice(view, 0, "Penny", false, counted("usual", 1.3))).toContain("Kaufland would have");
    // a guess and a real price of the same amount are two different things
    expect(sheetNoPrice(view, 0, "Penny", false, counted("reference", 1.19))).toContain("Kaufland would have");
  });
});
