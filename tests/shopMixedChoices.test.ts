// Product choices (rows of the Stores note) on the parts of a mixed buy (#238): a `no` and a `yes` row on one part, and the app-only mark of a part.
// Self-written notes and prices.
import { describe, expect, it } from "vitest";
import type { OfferRow, PriceCatalog, RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { withChoice } from "./choiceNote";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";

const TODAY = "2026-12-02";
const regular = (
  product: string,
  id: string,
  price: number,
  amount: string,
  extra: Partial<RegularRow> = {},
): RegularRow => ({
  brand: "",
  product,
  id,
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  page: "",
  ...extra,
});
const catalog = (rows: RegularRow[]): PriceCatalog => ({
  header: {
    chain: "aldi-nord",
    fetched: "2026-12-01T10:00",
    week: { from: "2026-11-30", until: "2026-12-06" },
    sources: [],
    misses: [],
  },
  offers: [],
  regular: rows,
});
const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
const ROWS = [regular("Puderzucker Gross", "p1", 1.49, "500 g"), regular("Puderzucker Klein", "p2", 0.99, "250 g")];

function lines(stores: string, rows: RegularRow[] = ROWS) {
  const input = planInput("- [ ] 750 g Puderzucker\n", stores, {
    catalogs: { "aldi-nord": formatCatalog(catalog(rows), "Aldi", "en") },
    today: TODAY,
  });
  const req = { today: TODAY, mode: "atMost" as const };
  const result = runPlan(input, req);
  return planView(result, input, req)?.stores[0]?.lines ?? [];
}
const choose = (product: string, choice: "yes" | "no") =>
  withChoice(STORES, { item: "Puderzucker", store: "Aldi", product, choice });
const parts = (l: ReturnType<typeof lines>[number] | undefined) => l?.parts?.map((p) => `${p.count} x ${p.pack}`);

describe("a choice on a part of a mix", () => {
  it("is a mix of both products without a choice", () => {
    expect(parts(lines(STORES)[0])).toEqual(["1 x 500 g", "1 x 250 g"]);
  });

  it("a `no` row in the Stores note on a part drops that product; the rest covers the need alone", () => {
    const [l] = lines(choose("Puderzucker Gross", "no"));
    expect(l.title).toBe("3 × 250 g Puderzucker");
    expect(l.price).toBe(2.97);
    const [k] = lines(choose("Puderzucker Klein", "no"));
    expect(k.title).toBe("2 × 500 g Puderzucker");
  });

  it("a `yes` row in the Stores note on a part makes it the only product: more packs of it, the other part is gone", () => {
    const [l] = lines(choose("Puderzucker Klein", "yes"));
    expect(l.parts).toBeUndefined();
    expect(l.title).toBe("3 × 250 g Puderzucker");
    expect(l.product).toBe("Puderzucker Klein");
    expect(lines(choose("Puderzucker Gross", "yes"))[0].title).toBe("2 × 500 g Puderzucker");
  });
});

describe("a choice written in the note by hand still counts (#673)", () => {
  const EXTRA = [...ROWS, regular("Puderzucker Teuer", "p3", 5, "250 g")];
  function view(stores: string) {
    const input = planInput("- [ ] 750 g Puderzucker\n", stores, {
      catalogs: { "aldi-nord": formatCatalog(catalog(EXTRA), "Aldi", "en") },
      today: TODAY,
    });
    const req = { today: TODAY, mode: "atMost" as const };
    return planView(runPlan(input, req), input, req);
  }
  it("a `yes` that forces the dearer product is named with the line, next to what it costs more", () => {
    const v = view(choose("Puderzucker Gross", "yes"));
    const [l] = v?.stores[0].lines ?? [];
    expect(l.product).toBe("Puderzucker Gross");
    expect(l.cheaper).toMatchObject({ product: "Puderzucker Klein" });
    expect(l.ownChoice).toBe(true);
    expect(v?.storePrices[0]["Aldi Nord"].price).toBe(l.price);
  });
  it("no hint when the `yes` product is not on sale this week (the line is not that product)", () => {
    const [l] = view(choose("Puderzucker Fehlt", "yes"))?.stores[0].lines ?? [];
    expect(l.ownChoice).toBeUndefined();
  });
  it("no hint for a `no`, also on a product the plan would not buy anyway", () => {
    expect(view(choose("Puderzucker Teuer", "no"))?.stores[0].lines[0].ownChoice).toBeUndefined();
    expect(view(choose("Puderzucker Gross", "no"))?.stores[0].lines[0].ownChoice).toBeUndefined();
  });
  it("no hint without a row, and none for a choice of the AI", () => {
    expect(view(STORES)?.stores[0].lines[0].ownChoice).toBeUndefined();
    const ai = choose("Puderzucker Gross", "yes").replace(/\| yes \|\n$/, "| ai-yes |\n");
    expect(view(ai)?.stores[0].lines[0].ownChoice).toBeUndefined();
  });
  it("a mix names the hint when one of its parts is the user's `yes`", () => {
    const [l] =
      view(choose("Puderzucker Klein", "yes").replace("Puderzucker Klein", "Puderzucker Klein"))?.stores[0].lines ?? [];
    expect(l.ownChoice).toBe(true);
  });
});

describe("app-only prices in a mix", () => {
  it("marks the line and the part when one part is only valid with the app", () => {
    const small: OfferRow = {
      brand: "",
      product: "Puderzucker Klein",
      id: "o2",
      appPrice: 0.79,
      amount: "250 g",
      unitPrice: "",
      from: "2026-11-30",
      until: "2026-12-05",
    };
    const c = { ...catalog([ROWS[0]]), offers: [small] };
    const input = planInput("- [ ] 750 g Puderzucker\n", STORES, {
      catalogs: { "aldi-nord": formatCatalog(c, "Aldi", "en") },
      today: TODAY,
    });
    const req = { today: TODAY, mode: "atMost" as const };
    const [l] = planView(runPlan(input, req), input, req)?.stores[0].lines ?? [];
    expect(l.parts?.map((p) => [p.pack, !!p.appOnly])).toEqual([
      ["500 g", false],
      ["250 g", true],
    ]);
    expect(l.appOnly).toBe(true);
  });
});
