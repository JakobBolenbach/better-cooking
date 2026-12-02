// The shape of a real plan (#238, round "buy names"): 17 lines like the ones a user's week of recipes writes, against a self-written
// catalog of regular prices like a discounter's sitemap, with the non-food and look-alike titles that a sitemap also holds. It shows
// which items meet a product now. Units that cannot be converted yet (spoon, cup, sprig) are the units round's job.
import { describe, expect, it } from "vitest";
import type { PriceCatalog, RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { itemFromLine, itemLine } from "../src/shopping";
import { planInput, runPlan, shopItemsFromList } from "../src/shopPlanItems";
import { wantedOf } from "../src/fetchPlan";

const TODAY = "2026-12-02";
const regular = (product: string, id: string, amount: string, price: number): RegularRow => ({
  product,
  id,
  brand: "",
  price,
  amount,
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  page: "",
});

/** What a discounter's catalog holds for these ingredients, and what a keyword search also reaches. */
const CATALOG: RegularRow[] = [
  regular("Schwarzer Pfeffer", "1", "50 g", 0.75),
  regular("Muskatnuss", "2", "50 g", 1.29),
  regular("Walnusskerne", "3", "200 g", 2.49),
  regular("Nudeln Spaghetti", "4", "500 g", 0.99),
  regular("Rosenkohl", "5", "750 g", 1.99),
  regular("Jodiertes Speisesalz", "6", "500 g", 0.39),
  regular("Geschirrspülsalz", "7", "2 kg", 0.29),
  regular("Gewürzsalz", "8", "90 g", 0.49),
  regular("Duschgel Zitrone", "9", "300 ml", 0.55),
  regular("Zitronen", "10", "500 g", 1.29),
  regular("Milchreis", "11", "500 g", 0.89),
  regular("Ingwer Shot", "12", "60 ml", 0.99),
  regular("Tafelfertiger Fond", "13", "400 ml", 1.39),
  regular("Butter", "14", "250 g", 2.19),
  regular("Vollmilch", "15", "1 l", 1.19),
  regular("Petersilie glatt", "16", "1 Stück", 0.99),
];

const catalog: PriceCatalog = {
  header: {
    chain: "aldi-nord",
    fetched: "2026-12-01T10:00",
    week: { from: "2026-11-30", until: "2026-12-06" },
    sources: [],
    misses: [],
  },
  offers: [],
  regular: CATALOG,
};

/** The lines of the recipes, as written there. */
const RECIPE_LINES = [
  "200 ml Geflügelfond, aus dem Glas",
  "Wasser, Wasser pro Nudeln",
  "frisch gemahlener Pfeffer",
  "geriebene Muskatnuss",
  "50 g schwarze Walnusskerne, ersatzweise normale Walnusskerne",
  "2 Zweige Thymian",
  "1 Schalotte",
  "400 g Rosenkohl",
  "250 g Nudeln (z. B. Pappardelle)",
  "2 EL Butter",
  "1 TL Salz",
  "1 Tasse Milch",
  "Salz",
  "Reis",
  "1 Zitrone",
  "1 Stück Ingwer",
  "Mineralwasser",
];

const list = RECIPE_LINES.map((l) => itemLine(itemFromLine(l, "Rezept"), "de")).join("\n");
const STORES =
  "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi | | | | yes |\n";

describe("a plan of 17 recipe lines against a discounter's catalog", () => {
  const input = planInput(list, STORES, {
    catalogs: { "aldi-nord": formatCatalog(catalog, "Aldi", "en") },
    today: TODAY,
  });
  const plan = runPlan(input, { mode: "atMost", today: TODAY });
  const priced = new Map(
    (plan.best?.stores ?? []).flatMap((s) => s.items.map((l) => [l.key, l.product ?? ""] as const)),
  );

  it("leaves water out and keeps mineral water", () => {
    const names = shopItemsFromList(list).map((i) => i.name);
    expect(names).not.toContain("Wasser");
    expect(names).toContain("Mineralwasser");
    expect(RECIPE_LINES).toHaveLength(17);
  });

  it("prices the items whose buy name a product has", () => {
    expect(input.items.map((i) => [i.name, priced.get(i.key) ?? null])).toEqual([
      ["Geflügelfond", null],
      ["frisch gemahlener Pfeffer", "Schwarzer Pfeffer"],
      ["geriebene Muskatnuss", "Muskatnuss"],
      ["schwarze Walnusskerne (ersatzweise normale Walnusskerne)", "Walnusskerne"],
      ["Thymian", null],
      ["Schalotte", null],
      ["Rosenkohl", "Rosenkohl"],
      ["Nudeln", "Nudeln Spaghetti"],
      // With the unit conversion (#314) spoons of butter and millilitres of milk are priced, and both salt lines are one need.
      ["Butter", "Butter"],
      ["Salz", "Jodiertes Speisesalz"],
      ["Milch", "Vollmilch"],
      ["Reis", null],
      ["Zitrone", "Zitronen"],
      ["Ingwer", null],
      ["Mineralwasser", null],
    ]);
  });

  it("wants the plain buy names from the stores, with the alternative to try after the main name", () => {
    expect(wantedOf(input.items).map((w) => [w.name, ...(w.alt ?? [])])).toEqual([
      ["Geflügelfond"],
      ["Pfeffer"],
      ["Muskatnuss"],
      ["schwarze Walnusskerne", "normale Walnusskerne"],
      ["Thymian"],
      ["Schalotte"],
      ["Rosenkohl"],
      ["Nudeln"],
      ["Butter"],
      ["Salz"],
      ["Milch"],
      ["Reis"],
      ["Zitrone"],
      ["Ingwer"],
      ["Mineralwasser"],
    ]);
  });

  it("does not take a look-alike or a non-food title for an item", () => {
    const all = new Set(priced.values());
    for (const bad of ["Geschirrspülsalz", "Gewürzsalz", "Duschgel Zitrone", "Milchreis", "Ingwer Shot"])
      expect(all).not.toContain(bad);
  });
});

describe("goods from a container written in brackets or after a comma", () => {
  const lines = [
    "Kichererbsen (aus der Dose)",
    "Gurken, im Glas",
    "rote oder gelbe Paprika",
    "Schweine- oder Rinderhack",
  ];
  const text = lines.map((l) => itemLine(itemFromLine(l, "Rezept"), "de")).join("\n");
  const rows = [
    regular("Kichererbsen", "21", "400 g Dose", 0.69),
    regular("Gewürzgurken", "22", "720 ml Glas", 1.19),
    regular("Rote Zwiebeln", "23", "1 kg", 1.49),
    regular("Rote Paprika", "24", "500 g", 1.99),
    regular("Schweine Schnitzel", "25", "400 g", 3.49),
    regular("Rinderhackfleisch", "26", "500 g", 4.49),
  ];
  const withRows: PriceCatalog = { ...catalog, regular: rows };
  const input = planInput(text, STORES, {
    catalogs: { "aldi-nord": formatCatalog(withRows, "Aldi", "en") },
    today: TODAY,
  });
  const plan = runPlan(input, { mode: "atMost", today: TODAY });
  const priced = new Map(
    (plan.best?.stores ?? []).flatMap((s) => s.items.map((l) => [l.key, l.product ?? ""] as const)),
  );

  it("searches the plain name and gives the container as the hint", () => {
    const wanted = wantedOf(input.items);
    expect(wanted.map((w) => [w.name, w.container ?? null])).toEqual([
      ["Kichererbsen", "Dose"],
      ["Gurken", "Glas"],
      ["rote Paprika", null],
      ["Schweinehack", null],
    ]);
    expect(wanted[3].alt).toEqual(["Rinderhack"]);
  });
  it("prices the tinned peas and never a fragment's product", () => {
    expect(priced.get(input.items[0].key)).toBe("Kichererbsen");
    const all = new Set(priced.values());
    for (const bad of ["Rote Zwiebeln", "Schweine Schnitzel"]) expect(all).not.toContain(bad);
  });
});
