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

// Four names, each with one more word than the one before (scores 100, 88, 76, 64): the first three fill the three top score bands, the fourth lies three bands under the best.
const LADDER = ["Butter", "Butter Weide", "Butter Weide Alm", "Butter Weide Alm Tal"];
const ladder = (kinds: Array<RegularRow["kind"]> = []) =>
  LADDER.map((t, i) => ({ ...row(t, `l${i}`, 1.9 + i / 10, "250 g", NOW), kind: kinds[i] ?? "regular" }));
const productsOf = (rows: RegularRow[], choices: ProductChoice[] = []) =>
  fetchedRows({
    items: shopItemsFromList("- [ ] 250 g Butter\n"),
    stores: [{ id: "s", name: "Aldi" }],
    catalogs: { s: asRows(rows) },
    choices,
    hand: [],
    today: NOW,
  }).rows.map((r) => r.product);
const choose = (choice: ProductChoice["choice"], products: string[]): ProductChoice[] =>
  products.map((product) => ({ item: "Butter", store: "Aldi", product, choice }));

describe("a product that fills no band", () => {
  it("the user refused: the usable row three bands lower is a candidate", () => {
    expect(productsOf(ladder(), choose("no", LADDER.slice(0, 3)))).toEqual([LADDER[3]]);
  });
  it("the AI refused (ai-no): it ranks last, the usable row lower down is taken", () => {
    expect(productsOf(ladder(), choose("ai-no", LADDER.slice(0, 3)))).toEqual([LADDER[3]]);
  });
  it("is a statt price: it does not push out a regular row", () => {
    expect(productsOf(ladder(["earlier", "earlier", "earlier"]))).toEqual([LADDER[3]]);
  });
  it("is a statt price, but a statt price still stands next to nothing regular", () => {
    expect(productsOf(ladder(["earlier", "earlier", "earlier", "earlier"])).length).toBeGreaterThan(0);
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

describe("the steps of the search", () => {
  const usableOnly = (t: string) => (p: MatchProduct) => p.title === t;
  it("the variants path: a usable variant lower down is found", () => {
    const titles = ["Zwiebeln rot", "Zwiebeln rot Weide", "Zwiebeln rot Weide Alm", "Zwiebeln rot Weide Alm Tal"];
    const ready = prepareCatalog<MatchProduct>(titles.map((title) => ({ title })));
    const found = matchSubstituting([prepareItem("Zwiebeln")], ready, {}, 3, usableOnly(titles[3]));
    expect(found.auto.map((m) => m.product.title)).toEqual([titles[3]]);
    expect(found.substitute).toBe(true);
  });
  it("without any usable product the products found stay (the line is unpriced as before), no substitute", () => {
    const titles = ["Butter", "Butter mild"];
    const ready = prepareCatalog<MatchProduct>(titles.map((title) => ({ title })));
    const found = matchSubstituting([prepareItem("Butter")], ready, {}, 3, () => false);
    expect(found.auto.map((m) => m.product.title).sort()).toEqual(titles);
    expect(found.substitute).toBe(false);
  });
  it("a product that is no candidate of the strict step stands in when nothing else is left", () => {
    const ready = prepareCatalog<MatchProduct>([{ title: "Butter" }]);
    const found = matchSubstituting(
      [prepareItem("Butter")],
      ready,
      {},
      3,
      () => true,
      () => false,
    );
    expect(found.auto.map((m) => m.product.title)).toEqual(["Butter"]);
  });
});

describe("a substitute", () => {
  it("is beaten by a statt price of the real name (as before)", () => {
    const rows = [
      { ...row("Vanillezucker", "v1", 1.2, "8 g", NOW), kind: "earlier" as const },
      row("Vanillinzucker", "v2", 0.9, "8 g", NOW),
    ];
    const found = fetchedRows({
      items: shopItemsFromList("- [ ] Vanillezucker\n"),
      stores: [{ id: "s", name: "Aldi" }],
      catalogs: { s: asRows(rows) },
      choices: [],
      hand: [],
      today: NOW,
    }).rows;
    expect(found.map((r) => [r.product, !!r.substitute, !!r.earlier])).toEqual([["Vanillezucker", false, true]]);
  });
  it("prices an item when the user refused every real product", () => {
    const rows = [row("Vanillezucker Extra", "v1", 1, "8 g", NOW), row("Vanillinzucker", "v2", 0.9, "8 g", NOW)];
    const found = fetchedRows({
      items: shopItemsFromList("- [ ] Vanillezucker\n"),
      stores: [{ id: "s", name: "Aldi" }],
      catalogs: { s: asRows(rows) },
      choices: [{ item: "Vanillezucker", store: "Aldi", product: "Vanillezucker Extra", choice: "no" }],
      hand: [],
      today: NOW,
    }).rows;
    expect(found.map((r) => [r.product, r.substitute])).toEqual([["Vanillinzucker", true]]);
  });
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
  it("1500 rows, 40 items (a quarter without hit, rows that cannot price), 3 stores stay within a generous limit", () => {
    const names = ["Butter", "Milch", "Mehl", "Zucker", "Reis", "Nudeln", "Salz", "Pfeffer"];
    const rows = Array.from({ length: 1500 }, (_, i) =>
      row(
        `${names[i % 8]} Sorte ${i % 37} ${i % 5 ? "mild" : "Bio"}`,
        `r${i}`,
        1 + (i % 9) / 10,
        i % 3 ? `${100 + (i % 7) * 50} g` : "3 Stück",
        NOW,
      ),
    );
    const list = Array.from(
      { length: 40 },
      (_, i) => `- [ ] ${100 + i} g ${i % 4 ? names[i % 8] : "Fenchelsamen"}`,
    ).join("\n");
    const catalog: PriceCatalog = {
      header: { chain: "aldi-nord", fetched: "2026-12-10T10:00", sources: [], misses: [] },
      offers: [],
      regular: rows,
    };
    const text = formatCatalog(catalog, "Aldi", "en");
    const t0 = Date.now();
    const got = fetchedRows({
      items: shopItemsFromList(list),
      stores: ["a", "b", "c"].map((id) => ({ id, name: id })),
      catalogs: { a: text, b: text, c: text },
      choices: [],
      hand: [],
      today: NOW,
    });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(got.rows.length).toBeGreaterThan(100);
  });
});
