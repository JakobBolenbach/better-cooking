// A price an earlier fetch found stays a candidate in the plan while newer, better named rows cannot price the need as well (#670, ADR 0012 "Rating",
// amended 17.12.2026). Self-written notes.
import { describe, expect, it } from "vitest";
import { fetchedRows } from "../src/fetchedRows";
import type { OfferRow, PriceCatalog, RegularRow } from "../src/priceCatalog";
import type { ProductChoice } from "../src/productChoices";
import { formatCatalog } from "../src/priceCatalogWrite";
import { prepareCatalog, prepareItem, type MatchProduct } from "../src/productMatch";
import { matchSubstituting } from "../src/productSubstitute";
import { planInput, shopItemsFromList } from "../src/shopPlanItems";
import { referenceSources } from "../src/shopReference";

const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";
const row = (product: string, id: string, price: number, amount: string, seen: string): RegularRow => ({
  product,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen,
  kind: "regular",
  id,
  page: "",
});
const plan = (list: string, rows: RegularRow[]): string[] => {
  const c: PriceCatalog = {
    header: { chain: "aldi-nord", fetched: "2026-12-10T10:00", sources: [], misses: [] },
    offers: [],
    regular: rows,
  };
  const input = planInput(list, STORES, {
    catalogs: { "aldi-nord": formatCatalog(c, "Aldi", "en") },
    today: "2026-12-10",
  });
  return input.prices.flatMap((p) => (p.product ? [p.product] : []));
};

describe("an earlier exact price stays a candidate", () => {
  const early = row("Deutsche Markenbutter mild gesäuert extra", "a", 2.19, "250 g", "2026-12-08");
  const later = (amount: string) =>
    ["Butter", "Butter mild", "Süßrahmbutter", "Butter Bio"].map((t, i) =>
      row(t, `n${i}`, 1.9 + i / 10, amount, "2026-12-10"),
    );

  it("against newer rows with a pack that does not fit (a piece, no amount)", () => {
    for (const amount of ["1 Stück", ""])
      expect(plan("- [ ] 250 g Butter\n", [early, ...later(amount)])).toContain(early.product);
  });
  it("and still gives way to newer rows that price the need as exactly", () => {
    expect(plan("- [ ] 250 g Butter\n", [early, ...later("250 g")])).not.toContain(early.product);
  });
});

describe("a row that cannot price the need fills no band", () => {
  it("so the row that can is kept", () => {
    const rows: MatchProduct[] = [
      { title: "Butter" },
      { title: "Butter mild" },
      { title: "Butter Bio" },
      { title: "Süßrahmbutter" },
      { title: "Deutsche Markenbutter mild gesäuert extra" },
    ];
    const ready = prepareCatalog(rows);
    const usable = (p: MatchProduct) => p.title.startsWith("Deutsche");
    const found = matchSubstituting([prepareItem("Butter")], ready, {}, 1, usable);
    expect(found.substitute).toBe(false);
    expect(found.auto.map((m) => m.product.title)).toContain("Deutsche Markenbutter mild gesäuert extra");
  });
});

const asRows = (rows: RegularRow[], offers: OfferRow[] = []): string =>
  formatCatalog(
    {
      header: {
        chain: "aldi-nord",
        fetched: "2026-12-10T10:00",
        week: { from: "2026-12-07", until: "2026-12-13" },
        sources: [],
        misses: [],
      },
      offers,
      regular: rows,
    },
    "Aldi",
    "en",
  );
const offerRow = (product: string, id: string): OfferRow => ({
  product,
  brand: "",
  price: 1.5,
  amount: "250 g",
  unitPrice: "",
  from: "2026-12-07",
  until: "2026-12-13",
  id,
});
const NOW = "2026-12-10";
const four = ["Butter", "Butter mild", "Süßrahmbutter", "Butter Bio"];

describe("a reference chain", () => {
  it("is not pushed out by better named offers: they are no reference and fill no band", () => {
    const text = asRows(
      [row("Deutsche Markenbutter mild gesäuert extra", "a", 2.19, "250 g", "2026-12-08")],
      four.map((t, i) => offerRow(t, `o${i}`)),
    );
    const sources = referenceSources({
      items: shopItemsFromList("- [ ] 250 g Butter\n"),
      catalogs: { "aldi-nord": text },
      choices: [],
      today: NOW,
    });
    expect(sources[0]?.rows.map((r) => r.product)).toEqual(["Deutsche Markenbutter mild gesäuert extra"]);
  });
});

describe("a product the user refused", () => {
  const items = shopItemsFromList("- [ ] 250 g Butter\n");
  const rows = [
    ...four.map((t, i) => row(t, `n${i}`, 1.9 + i / 10, "250 g", NOW)),
    row("Butter extra fein gesalzen", "z", 2.5, "250 g", NOW),
  ];
  const products = (choices: ProductChoice[]) =>
    fetchedRows({
      items,
      stores: [{ id: "s", name: "Aldi" }],
      catalogs: { s: asRows(rows) },
      choices,
      hand: [],
      today: NOW,
    }).rows.map((r) => r.product);

  it("fills no band, so the next usable candidates are the candidates", () => {
    const refuse = (product: string): ProductChoice => ({ item: "Butter", store: "Aldi", product, choice: "no" });
    const all = products([]);
    const without = products(four.slice(0, 3).map(refuse));
    expect(without.length).toBeGreaterThan(0);
    for (const t of four.slice(0, 3)) expect(without).not.toContain(t);
    expect(all).toContain("Butter");
    expect(without).toContain("Butter Bio");
  });
});

describe("a weakly named row stays no candidate", () => {
  it("more than two bands under the best usable row", () => {
    const weak = row("Bio Demeter Alpen Weide Butter ungesalzen extra mild", "w", 0.5, "250 g", NOW);
    const found = plan("- [ ] 250 g Butter\n", [
      weak,
      ...four.map((t, i) => row(t, `n${i}`, 2 + i / 10, "250 g", NOW)),
    ]);
    expect(found).not.toContain(weak.product);
  });
});

describe("a substitute", () => {
  it("is found when real products exist that cannot price the need, and it stays marked", () => {
    const ready = prepareCatalog<MatchProduct>([
      { title: "Vanillinzucker" },
      { title: "Vanillezucker Extra Bio Bourbon" },
    ]);
    const found = matchSubstituting([prepareItem("Vanillezucker")], ready, {}, 1, (p) => p.title === "Vanillinzucker");
    expect(found.auto.map((m) => m.product.title)).toEqual(["Vanillinzucker"]);
    expect(found.substitute).toBe(true);
  });
});

describe("the run time of the plan rows", () => {
  it("1500 rows, 40 items, 3 stores stay within a generous limit", () => {
    const names = ["Butter", "Milch", "Mehl", "Zucker", "Reis", "Nudeln", "Salz", "Pfeffer"];
    const rows = Array.from({ length: 1500 }, (_, i) =>
      row(
        `${names[i % 8]} Sorte ${i % 37} ${i % 5 ? "mild" : "Bio"}`,
        `r${i}`,
        1 + (i % 9) / 10,
        `${100 + (i % 7) * 50} g`,
        NOW,
      ),
    );
    const list = Array.from({ length: 40 }, (_, i) => `- [ ] ${100 + i} g ${names[i % 8]}`).join("\n");
    const text = asRows(rows);
    const t0 = Date.now();
    fetchedRows({
      items: shopItemsFromList(list),
      stores: ["a", "b", "c"].map((id) => ({ id, name: id })),
      catalogs: { a: text, b: text, c: text },
      choices: [],
      hand: [],
      today: NOW,
    });
    expect(Date.now() - t0).toBeLessThan(6000);
  });
});
