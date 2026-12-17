// A price an earlier fetch found stays a candidate in the plan while newer, better named rows cannot price the need as well (#670, ADR 0012 "Rating",
// amended 17.12.2026). Self-written notes.
import { describe, expect, it } from "vitest";
import type { PriceCatalog, RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { prepareCatalog, prepareItem, type MatchProduct } from "../src/productMatch";
import { matchSubstituting } from "../src/productSubstitute";
import { planInput } from "../src/shopPlanItems";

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
