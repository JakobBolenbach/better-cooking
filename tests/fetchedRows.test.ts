// Fetched prices in the plan (#238, ADR 0012): catalog notes, matching, product choices, the supersede rule for hand prices, "statt"
// prices, and what the plan makes of it. Self-written notes and lists.
import { describe, expect, it } from "vitest";
import { fetchedRows, readCatalog } from "../src/fetchedRows";
import type { OfferRow, PriceCatalog, RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { applyChoiceEdit, parseProductChoices } from "../src/productChoices";
import { planInput, runPlan, shopItemsFromList } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";

const TODAY = "2026-12-02";
const WEEK = { from: "2026-11-30", until: "2026-12-06" };

const offer = (o: Partial<OfferRow> & { product: string; id: string }): OfferRow => ({
  brand: "",
  price: 1,
  amount: "1 kg",
  unitPrice: "",
  from: "2026-11-30",
  until: "2026-12-05",
  ...o,
});
const regular = (r: Partial<RegularRow> & { product: string; id: string }): RegularRow => ({
  brand: "",
  price: 1,
  amount: "1 kg",
  unitPrice: "",
  seen: "2026-12-01",
  kind: "regular",
  page: "",
  ...r,
});
const catalog = (offers: OfferRow[], regulars: RegularRow[] = [], week = WEEK): PriceCatalog => ({
  header: { chain: "aldi-nord", fetched: "2026-12-01T10:00", week, sources: [], misses: [] },
  offers,
  regular: regulars,
});
const note = (c: PriceCatalog): string => formatCatalog(c, "Aldi", "en");

const STORES = `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Aldi Nord | Aldi | | | | yes |

## Rewe
- Place: Köln
`;
const HAND = (rows: string[]) =>
  `${STORES}
## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join("\n")}
`;

/** The plan input for a list, the stores note and the notes of the stores. */
const input = (list: string, stores: string, aldi?: PriceCatalog | string, extra: { app?: boolean } = {}) =>
  planInput(list, stores, {
    catalogs: aldi === undefined ? {} : { "aldi-nord": typeof aldi === "string" ? aldi : note(aldi) },
    today: TODAY,
    includeAppOnly: extra.app,
  });
const rowsOf = (i: ReturnType<typeof input>, store = "aldi nord") => i.prices.filter((p) => p.store === store);

describe("without a prices note", () => {
  it("the plan input is the one of the price book alone", () => {
    const list = "- [ ] 2 Zwiebeln\n";
    const stores = HAND(["| Rewe | Zwiebeln |  | 1.29 | 1 kg |  |  | 2026-11-20 | manual |"]);
    const plain = planInput(list, stores);
    expect(input(list, stores)).toEqual(plain);
    expect(plain.fetched).toEqual({});
    expect(input(list, stores, "")).toEqual(plain);
  });
});

describe("a packet of yeast on the list", () => {
  const c = catalog(
    [],
    [
      regular({ product: "Frischbackhefe", id: "h1", price: 0.49, amount: "42 g" }),
      regular({ product: "Würfelhefe", id: "h2", price: 0.45, amount: "42 g" }),
      regular({ product: "Frische Hefe", id: "h3", price: 0.5, amount: "42 g" }),
    ],
  );
  const dry = catalog([], [regular({ product: "Hefe", id: "h4", price: 0.69, amount: "7 g" })]);
  const products = (list: string, cat: PriceCatalog) => rowsOf(input(list, HAND([]), cat)).map((r) => r.product);
  it("meets no fresh yeast through the whole plan input", () => {
    expect(products("- [ ] 1 Päckchen Hefe\n", c)).toEqual([]);
    expect(products("- [ ] 1 Päckchen Hefe\n", dry)).toEqual(["Hefe"]);
  });
  it("keeps the packet apart from a cube or grams of the same list: no fresh yeast for it, no dry bag for the cube", () => {
    const both = catalog(
      [],
      [
        regular({ product: "Frischbackhefe", id: "h1", price: 0.4, amount: "42 g" }),
        regular({ product: "Hefe", id: "h4", price: 0.69, amount: "7 g" }),
      ],
    );
    for (const second of ["1 Würfel Hefe", "20 g Hefe"]) {
      const i = input(`- [ ] 1 Päckchen Hefe\n- [ ] ${second}\n`, HAND([]), both);
      const tags = i.prices.map((p) => p.need);
      expect(new Set(tags).size).toBe(2);
      const bag = i.prices.filter((p) => p.need?.endsWith("~")).map((p) => p.product);
      const cube = i.prices.filter((p) => !p.need?.endsWith("~")).map((p) => p.product);
      expect(bag).toEqual(["Hefe"]);
      expect(cube).toContain("Frischbackhefe");
    }
  });
  it("reads the amount column: a plain title with 42 g and a Hefewürfel are cubes, no packet match", () => {
    const cubes = catalog(
      [],
      [
        regular({ product: "Hefe", id: "h5", price: 0.4, amount: "42 g" }),
        regular({ product: "Hefewürfel", id: "h6", price: 0.45, amount: "2 x 42 g" }),
        regular({ product: "Bio Hefewürfel 2x42g", id: "h7", price: 0.9, amount: "84 g" }),
      ],
    );
    expect(products("- [ ] 1 Päckchen Hefe\n", cubes)).toEqual([]);
    expect(products("- [ ] 1 Würfel Hefe\n", cubes).length).toBeGreaterThan(0);
  });
  it("keeps the fresh yeast for a cube, grams and a fresh packet", () => {
    expect(products("- [ ] 1 Würfel Hefe\n", c).length).toBeGreaterThan(0);
    expect(products("- [ ] 20 g Hefe\n", c).length).toBeGreaterThan(0);
    expect(products("- [ ] 1 Päckchen frische Hefe\n", c).length).toBeGreaterThan(0);
  });
});

describe("matching and the rows a note gives", () => {
  const c = catalog(
    [offer({ product: "Gemüsezwiebeln", id: "o1", price: 1.99, amount: "2 kg" })],
    [
      regular({ product: "Röstzwiebeln", id: "r1", price: 1.5, amount: "100 g" }),
      regular({ product: "Zwiebelbrot", id: "r2", price: 2.5, amount: "500 g" }),
      regular({ product: "Weizenmehl Type 405", id: "r3", price: 0.89, amount: "1 kg" }),
      regular({ product: "Dinkelmehl", id: "r4", price: 1.79, amount: "1 kg" }),
    ],
  );
  it("takes the product that fits and names it", () => {
    const rows = rowsOf(input("- [ ] 2 Zwiebeln\n", HAND([]), c));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      item: "zwiebel",
      store: "aldi nord",
      price: 1.99,
      amount: "2 kg",
      product: "Gemüsezwiebeln",
      from: "2026-11-30",
      until: "2026-12-05",
      seen: "2026-12-01",
      source: "retailer page",
    });
  });
  it("takes a more specific product for a general item, never the other way", () => {
    const rows = rowsOf(input("- [ ] Mehl\n- [ ] Weizenmehl\n", HAND([]), c));
    expect(rows.filter((r) => r.item === "mehl").map((r) => r.product)).toEqual(["Weizenmehl Type 405"]);
    expect(rows.filter((r) => r.item === "weizenmehl").map((r) => r.product)).toEqual(["Weizenmehl Type 405"]);
  });
  it("is used by the plan, which names the product on the line", () => {
    const i = input("- [ ] 2 Zwiebeln\n", HAND([]), c);
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const view = planView(runPlan(i, req), i, req);
    const line = view?.stores.find((s) => s.name === "Aldi Nord")?.lines[0];
    expect(line).toMatchObject({ product: "Gemüsezwiebeln", price: 1.99 });
    expect(line?.choice).toEqual({ item: "Zwiebeln", store: "Aldi Nord", product: "Gemüsezwiebeln", always: false });
    expect(view?.stores[0].known).toEqual({ known: 1, of: 1 });
  });
  it("gives a row without a readable size a price per pack of one", () => {
    const rows = rowsOf(
      input("- [ ] Butter\n", HAND([]), catalog([], [regular({ product: "Butter", id: "b", amount: "" })])),
    );
    expect(rows[0].amount).toBe("1");
  });
  it("gives an app price its own row, and none when the setting is off", () => {
    const c2 = catalog([offer({ product: "Butter", id: "b", price: 1.99, appPrice: 1.59, amount: "250 g" })]);
    const rows = rowsOf(input("- [ ] Butter\n", HAND([]), c2));
    expect(rows.map((r) => [r.price, !!r.appOnly])).toEqual([
      [1.99, false],
      [1.59, true],
    ]);
    expect(rowsOf(input("- [ ] Butter\n", HAND([]), c2, { app: false })).map((r) => r.price)).toEqual([1.99]);
    const only = catalog([offer({ product: "Butter", id: "b", price: undefined, appPrice: 1.59, amount: "250 g" })]);
    expect(rowsOf(input("- [ ] Butter\n", HAND([]), only, { app: false }))).toEqual([]);
  });
  it("leaves out an offer that is over or not yet on, so it never uses up a place among the candidates", () => {
    const c2 = catalog(
      [
        offer({ product: "Butter A", id: "a", price: 1, amount: "250 g", from: "2026-11-01", until: "2026-11-05" }),
        offer({ product: "Butter B", id: "b", price: 1, amount: "250 g", from: "2026-12-07", until: "2026-12-12" }),
        offer({ product: "Butter C", id: "c", price: 2, amount: "250 g" }),
      ],
      [],
      { from: "2026-11-30", until: "2026-12-12" },
    );
    expect(rowsOf(input("- [ ] Butter\n", HAND([]), c2)).map((r) => r.product)).toEqual(["Butter C"]);
  });
  it("keeps at most the best candidates per item, the cheapest of equal ones first", () => {
    const many = catalog(
      [],
      Array.from({ length: 40 }, (_, i) =>
        regular({ product: `Butter ${i}`, id: `b${i}`, price: 2 + i / 10, amount: "250 g" }),
      ),
    );
    const rows = rowsOf(input("- [ ] Butter\n", HAND([]), many));
    expect(rows.length).toBeLessThanOrEqual(24);
    expect(rows[0].price).toBeLessThanOrEqual(2.1);
  });
});

describe("product choices", () => {
  const c = catalog(
    [],
    [
      regular({ product: "Gemüsezwiebeln", id: "r1", price: 1.2, amount: "1 kg" }),
      regular({ product: "Speisezwiebeln", id: "r2", price: 1.9, amount: "1 kg" }),
    ],
  );
  const choices = (rows: string[]) =>
    `\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n`;
  it("drops a product marked no", () => {
    const i = input("- [ ] Zwiebeln\n", HAND([]) + choices(["| Zwiebeln | Aldi | Gemüsezwiebeln | no |"]), c);
    expect(rowsOf(i).map((r) => r.product)).toEqual(["Speisezwiebeln"]);
  });
  it("takes only a product marked yes while the store has it, else the matching decides", () => {
    const yes = input("- [ ] Zwiebeln\n", HAND([]) + choices(["| Zwiebeln | Aldi | Speisezwiebeln | yes |"]), c);
    expect(rowsOf(yes).map((r) => r.product)).toEqual(["Speisezwiebeln"]);
    const gone = input("- [ ] Zwiebeln\n", HAND([]) + choices(["| Zwiebeln | Aldi | Schalotten | yes |"]), c);
    expect(
      rowsOf(gone)
        .map((r) => r.product)
        .sort(),
    ).toEqual(["Gemüsezwiebeln", "Speisezwiebeln"]);
  });
  it("falls back to matching when the yes product has no usable price today", () => {
    const c2 = catalog(
      [offer({ product: "Bio Zwiebeln", id: "o", price: 0.5, from: "2026-12-10", until: "2026-12-12" })],
      c.regular,
      {
        from: "2026-11-30",
        until: "2026-12-12",
      },
    );
    const i = input("- [ ] Zwiebeln\n", HAND([]) + choices(["| Zwiebeln | Aldi | Bio Zwiebeln | yes |"]), c2);
    expect(rowsOf(i).length).toBe(2);
  });
  it("tells the view whether a line was chosen by the user", () => {
    const i = input("- [ ] Zwiebeln\n", HAND([]) + choices(["| Zwiebeln | Aldi | Speisezwiebeln | yes |"]), c);
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const line = planView(runPlan(i, req), i, req)?.stores[0].lines[0];
    expect(line?.choice?.always).toBe(true);
    expect(parseProductChoices(HAND([]) + choices(["| Zwiebeln | Aldi | Speisezwiebeln | yes |"]))).toHaveLength(1);
  });
});

describe("one key, two needs (fresh and tinned)", () => {
  const c = catalog(
    [],
    [
      regular({ product: "Tomaten", id: "t1", price: 2.99, amount: "per kg" }),
      regular({ product: "Tomaten Dose", id: "t2", price: 0.59, amount: "400 g" }),
    ],
  );
  const list = "- [ ] 500 g Tomaten\n- [ ] 2 Dosen Tomaten (400 g)\n";
  it("matches each need on its own: tinned goods never price fresh ones and the other way round", () => {
    const i = input(list, HAND([]), c);
    expect(i.items).toHaveLength(2);
    const fresh = i.prices.filter((p) => p.need === "g");
    const tinned = i.prices.filter((p) => p.need === "g!");
    expect(fresh.map((p) => p.product)).toEqual(["Tomaten"]);
    expect(tinned.map((p) => p.product)).toEqual(["Tomaten Dose"]);
    expect(i.prices).toHaveLength(2);
  });
  it("prices the plan lines with their own product, and counts items, not rows", () => {
    const i = input(list, HAND([]), c);
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const view = planView(runPlan(i, req), i, req);
    const lines = view?.stores.find((s) => s.name === "Aldi Nord")?.lines ?? [];
    expect(lines.map((l) => [l.product, l.price]).sort()).toEqual(
      [
        ["Tomaten Dose", 1.18],
        ["Tomaten", 1.5],
      ].sort(),
    );
    expect(view?.stores.find((s) => s.name === "Aldi Nord")?.known).toEqual({ known: 2, of: 2 });
  });
});

describe("a yes choice is checked against the need and says what it costs", () => {
  const choices = (rows: string[]) =>
    `\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n`;
  const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
  it("passes over a yes product that is loose goods for a need from a container", () => {
    const c = catalog(
      [],
      [
        regular({ product: "Tomaten Dose", id: "t1", price: 0.59, amount: "400 g" }),
        regular({ product: "Tomaten Dose lose", id: "t2", price: 1.1, amount: "per kg" }),
      ],
    );
    const i = input(
      "- [ ] 2 Dosen Tomaten (400 g)\n",
      HAND([]) + choices(["| Tomaten | Aldi | Tomaten Dose lose | yes |"]),
      c,
    );
    // The other candidates stay, the planner takes the cheapest one usable for the need.
    expect(rowsOf(i).map((r) => r.product)).toContain("Tomaten Dose");
    const line = planView(runPlan(i, req), i, req)?.stores[0].lines[0];
    expect(line?.product).toBe("Tomaten Dose");
  });
  it("takes the yes product while it is usable, and the line says how much more it costs than the cheapest", () => {
    const c = catalog(
      [],
      [
        regular({ product: "Gemüsezwiebeln", id: "r1", price: 1.2, amount: "1 kg" }),
        regular({ product: "Speisezwiebeln", id: "r2", price: 1.9, amount: "1 kg" }),
      ],
    );
    const i = input("- [ ] 1 kg Zwiebeln\n", HAND([]) + choices(["| Zwiebeln | Aldi | Speisezwiebeln | yes |"]), c);
    const line = planView(runPlan(i, req), i, req)?.stores[0].lines[0];
    expect(line).toMatchObject({
      product: "Speisezwiebeln",
      price: 1.9,
      cheaper: { product: "Gemüsezwiebeln", extra: 0.7 },
    });
    // Without a choice the cheapest is taken, and nothing is said.
    const plain = input("- [ ] 1 kg Zwiebeln\n", HAND([]), c);
    const free = planView(runPlan(plain, req), plain, req)?.stores[0].lines[0];
    expect(free).toMatchObject({ product: "Gemüsezwiebeln", price: 1.2 });
    expect(free?.cheaper).toBeUndefined();
  });
});

describe("a fetched regular price against a hand-written one", () => {
  const fetched = catalog(
    [],
    [regular({ product: "Zwiebeln", id: "z", price: 1.29, amount: "1 kg", seen: "2026-12-01" })],
  );
  const list = "- [ ] Zwiebeln\n";
  const hand = (cells: string) => HAND([`| Aldi | Zwiebeln |${cells}`]);
  const handPrices = (stores: string, cat = fetched) =>
    input(list, stores, cat).prices.filter((p) => p.source !== "retailer page");

  it("supersedes an older hand price of the same store and item", () => {
    expect(handPrices(hand("  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"))).toEqual([]);
  });
  it("does not supersede a hand price of the same day: the hand price wins", () => {
    expect(handPrices(hand("  | 0.99 | 1 kg |  |  | 2026-12-01 | manual |"))).toHaveLength(1);
  });
  it("does not supersede a newer hand price", () => {
    expect(handPrices(hand("  | 0.99 | 1 kg |  |  | 2026-12-02 | manual |"))).toHaveLength(1);
  });
  it("never supersedes a hand row without Seen", () => {
    expect(handPrices(hand("  | 0.99 | 1 kg |  |  |  | manual |"))).toHaveLength(1);
  });
  it("never supersedes a hand offer", () => {
    expect(handPrices(hand("  | 0.99 | 1 kg | 2026-11-30 | 2026-12-06 | 2026-11-20 | flyer |"))).toHaveLength(1);
  });
  it("leaves the hand price of another store alone", () => {
    const other = HAND(["| Rewe | Zwiebeln |  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"]);
    expect(handPrices(other)).toHaveLength(1);
  });
  it("is not taken away by a product the user rejected", () => {
    const stores = `${hand("  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |")}\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Zwiebeln | Aldi | Zwiebeln | no |\n`;
    expect(handPrices(stores)).toHaveLength(1);
    const ai = stores.replace("| no |", "| ai-no |");
    expect(handPrices(ai)).toHaveLength(1);
  });
  it("is not taken away by a row that does not match the item (a wrong or hostile row cannot supersede)", () => {
    const wrong = catalog([], [regular({ product: "Zwiebelbrot", id: "z", price: 1.29, amount: "1 kg" })]);
    expect(handPrices(hand("  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"), wrong)).toHaveLength(1);
  });
  it("with a brand is superseded only by a fetched row of that brand", () => {
    const brandHand = HAND(["| Aldi | Zwiebeln | Gut | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"]);
    expect(handPrices(brandHand)).toHaveLength(1); // the fetched row has no brand: both stay
    const gut = catalog([], [regular({ product: "Gut Zwiebeln", brand: "Gut", id: "z", price: 1.29 })]);
    expect(handPrices(brandHand, gut)).toEqual([]);
    const other = catalog([], [regular({ product: "Fix Zwiebeln", brand: "Fix", id: "z", price: 1.29 })]);
    expect(handPrices(brandHand, other)).toHaveLength(1);
  });
  it("leaves both rows to the planner when the hand price stays", () => {
    const i = input(list, hand("  | 0.99 | 1 kg |  |  | 2026-12-01 | manual |"), fetched);
    expect(rowsOf(i).map((r) => r.price)).toEqual([0.99, 1.29]);
  });
  it("also drops the copies of the superseded row for a more specific item", () => {
    const stores = HAND(["| Aldi | Zwiebeln |  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"]);
    const i = input("- [ ] Gemüsezwiebeln\n- [ ] Zwiebeln\n", stores, fetched);
    expect(i.prices.filter((p) => p.fallback)).toEqual([]);
  });
});

describe("earlier (statt) prices", () => {
  const earlier = regular({ product: "Butter", id: "e", price: 2.49, amount: "250 g", kind: "earlier" });
  const list = "- [ ] Butter\n";
  it("is a regular price marked earlier where nothing else says what the item costs", () => {
    const rows = rowsOf(input(list, HAND([]), catalog([], [earlier])));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ price: 2.49, earlier: true, seen: "2026-12-01" });
    expect(rows[0].from).toBeUndefined();
  });
  it("gives way to a regular row of the store", () => {
    const rows = rowsOf(
      input(
        list,
        HAND([]),
        catalog([], [earlier, regular({ product: "Butter", id: "r", price: 1.99, amount: "250 g" })]),
      ),
    );
    expect(rows.map((r) => !!r.earlier)).toEqual([false]);
  });
  it("gives way to a hand-written regular price, and never supersedes it", () => {
    const stores = HAND(["| Aldi | Butter |  | 1.79 | 250 g |  |  | 2020-01-01 | manual |"]);
    const i = input(list, stores, catalog([], [earlier]));
    expect(rowsOf(i).map((r) => [r.price, !!r.earlier])).toEqual([[1.79, false]]);
  });
  it("counts next to an offer, which competes as usual", () => {
    const c = catalog([offer({ product: "Butter", id: "o", price: 1.79, amount: "250 g" })], [earlier]);
    expect(rowsOf(input(list, HAND([]), c)).map((r) => [r.price, !!r.earlier])).toEqual([
      [1.79, false],
      [2.49, true],
    ]);
  });
  it("is shown as an earlier price in the plan", () => {
    const i = input(list, HAND([]), catalog([], [earlier]));
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    expect(planView(runPlan(i, req), i, req)?.stores[0].lines[0].earlier).toBe(true);
  });
});

describe("a note the plan cannot read", () => {
  const good = note(catalog([], [regular({ product: "Butter", id: "r", price: 1.99, amount: "250 g" })]));
  it("is treated as missing, and the store is marked damaged", () => {
    const damaged = good.replace("regular: 1", "regular: 5");
    const result = fetchedRows({
      items: shopItemsFromList("- [ ] Butter\n"),
      stores: [{ id: "aldi", name: "Aldi" }],
      catalogs: { aldi: damaged },
      choices: [],
      hand: [],
      today: TODAY,
    });
    expect(result.rows).toEqual([]);
    expect(result.stores.aldi).toEqual({ state: "damaged" });
  });
  it("is shown by the view (that offers are old is the fetch bar's line, not the plan's)", () => {
    const stores = HAND(["| Rewe | Butter |  | 1.99 | 250 g |  |  | 2026-11-20 | manual |"]);
    const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
    const damaged = input("- [ ] Butter\n", stores, good.replace("regular: 1", "regular: 5"));
    expect(planView(runPlan(damaged, req), damaged, req)).toMatchObject({ damaged: ["Aldi Nord"] });
  });
  it("is ignored when it is another note, not ours", () => {
    expect(readCatalog("# My notes about Aldi\n\n- cheap")).toEqual({});
    expect(readCatalog("   ")).toEqual({});
    expect(readCatalog(undefined)).toEqual({});
    const i = input("- [ ] Butter\n", HAND([]), "# My notes about Aldi");
    expect(i.fetched).toEqual({});
  });
});

describe("hostile products", () => {
  it("are priced as plain text and never change the plan's structure", () => {
    const c = catalog(
      [],
      [
        regular({
          product: "Butter [[Secret]] <script>alert(1)</script> | 0.01",
          id: "h",
          price: 1.99,
          amount: "250 g",
        }),
        regular({ product: "# Butter\n- [ ] task", id: "h2", price: 2.5, amount: "250 g" }),
      ],
    );
    const i = input("- [ ] Butter\n", HAND([]), c);
    const rows = rowsOf(i);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.product).not.toMatch(/\[\[|<script|\n/);
      expect(r.price).toBeGreaterThan(0.5);
    }
  });
  it("stay harmless in the Stores note when a click writes them as a choice, also written again", () => {
    const c = catalog([], [regular({ product: "Butter `$= dv.pages()` `x`", id: "bq", price: 1.99, amount: "250 g" })]);
    const row = rowsOf(input("- [ ] Butter\n", HAND([]), c))[0];
    expect(row.product).toBe("Butter `$= dv.pages()` `x`");
    const once = applyChoiceEdit(
      HAND([]),
      { kind: "set", item: "Butter", store: "Aldi", product: row.product ?? "", choice: "no" },
      "en",
    );
    expect(once).not.toMatch(/(?<!\\)`/);
    const choice = parseProductChoices(once)[0];
    expect(choice.product).toBe(row.product);
    const twice = applyChoiceEdit(once, { kind: "set", ...choice, choice: "yes" }, "en");
    expect(twice).not.toMatch(/(?<!\\)`/);
    expect(twice.split("\n").filter((l) => l.includes("dv.pages"))).toHaveLength(1);
    expect(twice).toContain(
      once
        .split("\n")
        .find((l) => l.includes("dv.pages"))
        ?.replace("| no |", "| yes |"),
    );
  });
});

describe("choices and superseding stay within the need (review of #284)", () => {
  const choices = (rows: string[]) =>
    `\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n`;
  const tomatoes = catalog(
    [],
    [
      regular({ product: "Tomaten", id: "t1", price: 2.99, amount: "per kg" }),
      regular({ product: "Tomaten Dose", id: "t2", price: 0.59, amount: "400 g" }),
    ],
  );
  const both = "- [ ] 500 g Tomaten\n- [ ] 2 Dosen Tomaten (400 g)\n";

  it("a yes on a tin does not affect the fresh need of the same key", () => {
    const stores = HAND([]) + choices(["| Tomaten | Aldi | Tomaten Dose | yes |"]);
    const i = input(both, stores, tomatoes);
    expect(i.prices.filter((p) => p.need === "g").map((p) => p.product)).toEqual(["Tomaten"]);
    expect(i.prices.filter((p) => p.need === "g!").map((p) => p.product)).toEqual(["Tomaten Dose"]);
  });
  it("a yes for a product that never passed the matching is no candidate and supersedes no hand price", () => {
    const stores =
      HAND(["| Aldi | Zwiebeln |  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"]) +
      choices(["| Zwiebeln | Aldi | Zwiebelbrot | yes |"]);
    const bread = catalog([], [regular({ product: "Zwiebelbrot", id: "b", price: 1.29, amount: "1 kg" })]);
    const i = input("- [ ] Zwiebeln\n", stores, bread);
    expect(i.prices.map((p) => [p.product, p.price])).toEqual([[undefined, 0.99]]);
  });
  it("a fetched row without an amount (a pack of one) does not supersede a hand price for a weight", () => {
    const stores = HAND(["| Aldi | Mehl |  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"]);
    const noAmount = catalog([], [regular({ product: "Weizenmehl", id: "m", price: 1.19, amount: "" })]);
    const i = input("- [ ] 1 kg Mehl\n", stores, noAmount);
    expect(i.prices.filter((p) => p.source !== "retailer page").map((p) => p.price)).toEqual([0.99]);
  });
  it("a regular row that cannot price the need does not suppress a usable statt price", () => {
    const rows = [
      regular({ product: "Weizenmehl", id: "m", price: 1.19, amount: "" }),
      regular({ product: "Weizenmehl", id: "e", price: 1.39, amount: "1 kg", kind: "earlier" }),
    ];
    const i = input("- [ ] 1 kg Mehl\n", HAND([]), catalog([], rows));
    expect(rowsOf(i).some((r) => r.earlier && r.price === 1.39)).toBe(true);
  });
  it("supersedes a hand price only for the need the fetched row can price; the other need keeps it", () => {
    const stores = HAND(["| Aldi | Tomaten |  | 0.69 | 400 g |  |  | 2026-11-20 | manual |"]);
    const tinOnly = catalog([], [tomatoes.regular[1]]);
    const i = input(both, stores, tinOnly);
    const hand = i.prices.filter((p) => p.source !== "retailer page");
    expect(hand.map((p) => [p.price, p.need])).toEqual([[0.69, "g"]]);
  });
  it("supersedes the hand price completely when every need of the key is priced by a fetched row", () => {
    const stores = HAND(["| Aldi | Tomaten |  | 0.69 | 400 g |  |  | 2026-11-20 | manual |"]);
    const i = input("- [ ] 2 Dosen Tomaten (400 g)\n", stores, tomatoes);
    expect(i.prices.filter((p) => p.source !== "retailer page")).toEqual([]);
  });

  describe("ai-no", () => {
    const onions = catalog(
      [],
      [
        regular({ product: "Gemüsezwiebeln", id: "r1", price: 1.2, amount: "1 kg" }),
        regular({ product: "Speisezwiebeln", id: "r2", price: 1.9, amount: "1 kg" }),
      ],
    );
    it("is never removed: as the only candidate it is priced and marked", () => {
      const one = catalog([], [onions.regular[0]]);
      const i = input(
        "- [ ] 1 kg Zwiebeln\n",
        HAND([]) + choices(["| Zwiebeln | Aldi | Gemüsezwiebeln | ai-no |"]),
        one,
      );
      expect(rowsOf(i).map((r) => [r.product, r.aiNo])).toEqual([["Gemüsezwiebeln", true]]);
      const req = { today: TODAY, mode: "atMost" as const, settings: { perStoreCost: 0 } };
      expect(planView(runPlan(i, req), i, req)?.stores[0].lines[0].aiNo).toBe(true);
    });
    it("is left out of the pricing while another candidate is usable", () => {
      const i = input(
        "- [ ] 1 kg Zwiebeln\n",
        HAND([]) + choices(["| Zwiebeln | Aldi | Gemüsezwiebeln | ai-no |"]),
        onions,
      );
      expect(rowsOf(i).map((r) => [r.product, r.aiNo])).toEqual([["Speisezwiebeln", undefined]]);
    });
    it("as the last resort never supersedes a hand price", () => {
      const stores =
        HAND(["| Aldi | Zwiebeln |  | 0.99 | 1 kg |  |  | 2026-11-20 | manual |"]) +
        choices(["| Zwiebeln | Aldi | Gemüsezwiebeln | ai-no |"]);
      const i = input("- [ ] 1 kg Zwiebeln\n", stores, catalog([], [onions.regular[0]]));
      expect(i.prices.filter((p) => p.source !== "retailer page")).toHaveLength(1);
    });
  });
});
