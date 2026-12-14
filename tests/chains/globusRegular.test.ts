import { describe, expect, it } from "vitest";
import { fetchGlobusRegular, onFlyer, parseSuggest, searchTerm } from "../../src/chains/globusRegular";
import { FetchFailure, type Market, type WantedItem } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { flyer, FOOD_PAGE, suggest } from "./globusFixtures";

const TODAY = "2026-12-08";
/** A flyer of this week with one article that no test item meets: it covers today and hides nothing. */
const COVER = [
  { id: "999", title: "Zzz Beispiel", price: 9.99, from: "2026-12-07", until: "2026-12-12", kind: "offer" as const },
];
const BASE = "https://produkte.globus.de";
const MARKET: Market = { chain: "globus", id: "mus/musterstadt", label: "Musterstadt" };
const want = (key: string, name: string, unit?: string): WantedItem => ({ key, name, ...(unit ? { unit } : {}) });
const url = (term: string): string => `/musterstadt/suggest?search=${term}`;

const BUTTER = suggest([
  {
    id: "4000000000011",
    name: "Markenbutter, mild gesäuert 250g",
    price: "1,79 €",
    unit: "7,16 € / 1&nbsp;kg",
    category: ["Menü", "Milchprodukte &amp; Eier"],
  },
  { id: "4000000000028", name: "Butter-Spritzgebäck 200g", price: "3,99 €", unit: "19,95 € / 1&nbsp;kg" },
  { id: "4000000000035", name: "Butterbrot-Papier, 16m x 28cm", price: "2,19 €", unit: "0,14 € / 1&nbsp;m" },
]);
const ZWIEBELN = suggest([
  { id: "2070000092501", name: "Zwiebeln gelb, je kg", price: "1,11 €" },
  { id: "2070000092518", name: "Röstzwiebeln 150 g", price: "1,49 €", unit: "9,93 € / 1&nbsp;kg" },
]);

describe("parseSuggest", () => {
  const read = parseSuggest(BUTTER)!;

  it("reads name, price, unit price, number and department", () => {
    expect(read).toHaveLength(3);
    expect(read[0]).toEqual({
      id: "4000000000011",
      title: "Markenbutter, mild gesäuert 250g",
      price: 1.79,
      sizeText: "mild gesäuert 250g",
      unitPriceText: "7,16 EUR/kg",
      category: "Milchprodukte & Eier",
      kind: "regular",
      page: "/musterstadt/vorrat/4000000000011/beispiel",
    });
  });

  it("keeps a size only when the name carries one, and no unit price on other scales", () => {
    expect(parseSuggest(ZWIEBELN)![0]).toMatchObject({ title: "Zwiebeln gelb, je kg", sizeText: "je kg" });
    expect(parseSuggest(ZWIEBELN)![0].unitPriceText).toBeUndefined();
    expect(read[2].unitPriceText).toBeUndefined();
    expect(
      parseSuggest(suggest([{ id: "1111111", name: "Frische Milch 1,8% Fett", price: "0,99 €" }]))![0].sizeText,
    ).toBeUndefined();
  });

  it("is null when the container is there but the product class or the price span is renamed", () => {
    const renamedClass = BUTTER.split("search-suggest-product js-result").join("search-suggest-item js-result");
    expect(renamedClass).toContain("search-suggest-container");
    expect(parseSuggest(renamedClass)).toBeNull();
    expect(parseSuggest(BUTTER.split("search-suggest-product-price").join("search-suggest-cost"))).toBeNull();
    expect(parseSuggest(BUTTER.replace("search-suggest-container", "other-container"))).toBeNull();
    expect(parseSuggest('<div class="search-suggest-container"></div>')).toBeNull();
  });

  it("is empty for the no-result answer and null for anything else", () => {
    expect(parseSuggest(suggest([]))).toEqual([]);
    expect(parseSuggest("<html><body>Wartung</body></html>")).toBeNull();
    expect(parseSuggest("")).toBeNull();
  });

  it("takes the number from the address when the hidden data is missing, and skips what has no price or no number", () => {
    const html = suggest([
      { name: "Ohne Meta", price: "1,00 €" },
      { id: "5000000000", name: "Ohne Preis", price: "" },
    ]).replace(/<input type="hidden"[^>]*>/g, "");
    const none = parseSuggest(html.replace(/\/0\/beispiel/, "/x/beispiel"))!;
    expect(none).toBeNull();
    const withUrl = suggest([{ id: "5000000001", name: "Aus Adresse", price: "1,00 €" }]).replace(
      /<input type="hidden"[^>]*>/g,
      "",
    );
    expect(parseSuggest(withUrl)![0]).toMatchObject({ id: "5000000001", title: "Aus Adresse" });
  });

  it("reads at most twelve products and returns no markup (hostile fixtures)", () => {
    const many = suggest(
      Array.from({ length: 30 }, (_, n) => ({ id: `${6000000 + n}`, name: `Produkt ${n}`, price: "1,00 €" })),
    );
    expect(parseSuggest(many)).toHaveLength(12);
    const evil = parseSuggest(
      suggest([
        {
          id: "7000000",
          name: "<script>x</script>Tomaten | [[Link]]\n# Kopf" + String.fromCharCode(0x202e),
          price: "1,00 €",
          unit: "1,00 € / 1 kg",
        },
        { id: "7000001", name: "A", price: "1,00 € <img>" },
        { id: "7000002\n- Market: x", name: "B", price: "2,00 €" },
      ]),
    )!;
    expect(evil.map((p) => p.id)).toEqual(["7000000"]);
    for (const p of evil) expect(`${p.id}${p.title}`).not.toMatch(/[<>\n\r]|\u202e/);
  });
});

describe("onFlyer", () => {
  const row = (id: string, title: string, price: number, from = "2026-12-07", until = "2026-12-12") =>
    ({ id, title, price, from, until, kind: "offer" }) as const;
  const milk = { id: "4045", title: "Frische H-Milch 3,8% Fett", price: 0.99, kind: "regular" } as const;

  it("is true for the same article number, or the same price with a shared word, only while the offer runs", () => {
    expect(onFlyer(milk, [row("4045", "Etwas anderes", 1.5)], "2026-12-08")).toBe(true);
    expect(onFlyer(milk, [row("1", "Beispiel H-Milch oder Frische Milch", 0.99)], "2026-12-08")).toBe(true);
    expect(onFlyer(milk, [row("1", "Beispiel H-Milch", 0.99)], "2026-12-13")).toBe(false);
    expect(onFlyer(milk, [row("1", "Beispiel H-Milch", 0.99)], "2026-12-06")).toBe(false);
  });

  it("is false for another price, or the same price of an unrelated product", () => {
    expect(onFlyer(milk, [row("1", "Beispiel H-Milch", 1.09)], "2026-12-08")).toBe(false);
    expect(onFlyer(milk, [row("1", "Beispiel-Nudeln", 0.99)], "2026-12-08")).toBe(false);
    expect(onFlyer(milk, [], "2026-12-08")).toBe(false);
  });
});

describe("searchTerm", () => {
  it("drops bracketed text and caps the length", () => {
    expect(searchTerm("Tomaten (Dose) [bio]")).toBe("Tomaten");
    expect(searchTerm("rote Zwiebeln")).toBe("rote Zwiebeln");
    expect(searchTerm("(nur Klammer)")).toBe("");
    expect(searchTerm("x".repeat(200))).toHaveLength(60);
  });
});

describe("fetchGlobusRegular", () => {
  it("makes one request per item, keeps the best matches with their pages and reports misses", async () => {
    const { get, calls } = fakeGet(
      { [url("Butter")]: BUTTER, [url("Zwiebeln")]: ZWIEBELN, [url("Safran")]: suggest([]) },
      BASE,
    );
    const out = await fetchGlobusRegular(
      MARKET,
      [want("butter", "Butter"), want("zw", "Zwiebeln"), want("saf", "Safran")],
      get,
      TODAY,
      COVER,
    );
    expect(out.status).toBe("ok");
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/musterstadt/suggest?search=Butter`,
      `${BASE}/musterstadt/suggest?search=Zwiebeln`,
      `${BASE}/musterstadt/suggest?search=Safran`,
    ]);
    const ids = out.products.map((p) => p.id);
    expect(ids[0]).toBe("4000000000011");
    expect(ids).not.toContain("4000000000035");
    expect(ids).toContain("2070000092501");
    expect(out.products.find((p) => p.id === "2070000092501")?.page).toBeDefined();
    expect(out.misses).toEqual(["saf"]);
    expect(out.products.every((p) => p.kind === "regular")).toBe(true);
    expect(new Set(out.products.map((p) => p.id)).size).toBe(out.products.length);
    expect(out.urls).toEqual(calls.map((c) => c.url));
  });

  it("keeps the full-fat product of a light name, the plan prices the line with it as an estimate (issue #363)", async () => {
    const FETA = suggest([
      { id: "4000000000042", name: "Feta Käse 200g", price: "1,99 €" },
      { id: "4000000000059", name: "Joghurt 500g", price: "0,89 €" },
    ]);
    const { get } = fakeGet({ [url("Light%20Feta")]: FETA }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("f", "Light Feta")], get, TODAY, COVER);
    expect(out.products.map((p) => p.id)).toEqual(["4000000000042"]);
    expect(out.misses ?? []).toEqual([]);
  });

  it("searches the alternative name as asked before it takes the full-fat product of the first name (issue #363)", async () => {
    const FETA = suggest([{ id: "4000000000042", name: "Feta Käse 200g", price: "1,99 €" }]);
    const HIRTEN = suggest([{ id: "4000000000066", name: "Hirtenkäse 200g", price: "2,49 €" }]);
    const { get, calls } = fakeGet({ [url("Light%20Feta")]: FETA, [url("Hirtenk%C3%A4se")]: HIRTEN }, BASE);
    const item: WantedItem = { key: "f", name: "Light Feta", alt: ["Hirtenkäse"] };
    const out = await fetchGlobusRegular(MARKET, [item], get, TODAY, COVER);
    expect(out.products.map((p) => p.id)).toEqual(["4000000000066"]);
    expect(calls).toHaveLength(2);
  });

  it("writes a product once when it fits two items", async () => {
    const { get } = fakeGet({ [url("Butter")]: BUTTER, [url("Markenbutter")]: BUTTER }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Markenbutter")], get, TODAY, COVER);
    const ids = out.products.map((p) => p.id);
    expect(ids.filter((i) => i === "4000000000011")).toHaveLength(1);
  });

  it("encodes the search words and sends nothing else from the item", async () => {
    const { get, calls } = fakeGet({}, BASE);
    await fetchGlobusRegular(MARKET, [want("t", "Tomaten & Gurken (Dose) /x?y=1#z")], get, TODAY, COVER);
    expect(calls[0].url).toBe(`${BASE}/musterstadt/suggest?search=Tomaten%20%26%20Gurken%20%2Fx%3Fy%3D1%23z`);
    expect(new URL(calls[0].url).host).toBe("produkte.globus.de");
    expect(calls[0].options).toBeUndefined();
  });

  it("builds no address from a market id of another shape", async () => {
    const { get, calls } = fakeGet({}, BASE);
    const out = await fetchGlobusRegular({ ...MARKET, id: "mus/../evil" }, [want("a", "Butter")], get, TODAY, COVER);
    expect(out).toMatchObject({ status: "error", products: [] });
    expect((await fetchGlobusRegular(null, [want("a", "Butter")], get, TODAY, COVER)).status).toBe("error");
    expect(calls).toEqual([]);
  });

  it("is changed when the answers have no product list, and writes no misses then", async () => {
    const { get } = fakeGet({ [url("Butter")]: "<html>Wartung</html>", [url("Mehl")]: "<html>Wartung</html>" }, BASE);
    const out = await fetchGlobusRegular(
      MARKET,
      [want("a", "Butter"), want("b", "Mehl"), want("c", "Salz")],
      get,
      TODAY,
      [],
    );
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(out.misses).toBeUndefined();
  });

  it("does not make an unreadable answer a miss when others are readable, and says so (partial)", async () => {
    const { get } = fakeGet({ [url("Butter")]: BUTTER }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], get, TODAY, COVER);
    expect(out.status).toBe("partial");
    expect(out.misses).toEqual([]);
    expect(out.note).toContain("1 search answer(s)");
  });

  it("keeps what it read when the limit is reached, and nothing when blocked", async () => {
    const limit = fakeGet({ [url("Butter")]: BUTTER, [url("Mehl")]: new FetchFailure("limit", "100 requests") }, BASE);
    const partial = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], limit.get, TODAY, COVER);
    expect(partial.status).toBe("partial");
    expect(partial.products.length).toBeGreaterThan(0);
    expect(partial.asked).toEqual(["a"]);
    const blocked = fakeGet({ [url("Butter")]: BUTTER, [url("Mehl")]: new FetchFailure("blocked", "429") }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], blocked.get, TODAY, COVER);
    expect(out).toMatchObject({ status: "blocked", products: [] });
  });

  it("keeps the rows read so far when one search times out, loses the connection, gets a server error or is too large (partial)", async () => {
    for (const kind of ["timeout", "offline", "server", "tooLarge"] as const) {
      const { get } = fakeGet({ [url("Butter")]: BUTTER, [url("Mehl")]: new FetchFailure(kind, "x") }, BASE);
      const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], get, TODAY, COVER);
      expect(out.status).toBe("partial");
      expect(out.products.length).toBeGreaterThan(0);
    }
  });

  it("a failure on the first search, with no row or miss read yet, is no partial run (no connection stays offline)", async () => {
    for (const [kind, status] of [
      ["offline", "offline"],
      ["timeout", "offline"],
      ["tooLarge", "changed"],
    ] as const) {
      const { get } = fakeGet({ [url("Butter")]: new FetchFailure(kind, "x") }, BASE);
      const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], get, TODAY, COVER);
      expect(out).toMatchObject({ status, products: [] });
    }
  });

  describe("offer prices of the day", () => {
    const MILK = suggest([
      { id: "4045000000001", name: "Frische H-Milch 3,8% Fett, 1 l", price: "0,99 €", unit: "0,99 € / 1&nbsp;l" },
    ]);
    const FLYER = flyer([
      {
        name: FOOD_PAGE,
        articles: [{ id: "77", title: "Beispiel H-Milch oder Frische Milch", price: "0,99 €", menge: "je 1 l" }],
      },
    ]);
    const wantMilk = [want("milk", "H-Milch", "ml")];

    it("gives no regular row for a product that is on the flyer today, and is no miss (offers handed in)", async () => {
      const { get, calls } = fakeGet({ [url("H-Milch")]: MILK }, BASE);
      const rows = [
        {
          id: "77",
          title: "Beispiel H-Milch oder Frische Milch",
          price: 0.99,
          from: "2026-12-07",
          until: "2026-12-12",
          kind: "offer" as const,
        },
      ];
      const out = await fetchGlobusRegular(MARKET, wantMilk, get, TODAY, rows);
      expect(out.status).toBe("ok");
      expect(out.products).toEqual([]);
      expect(out.misses).toEqual([]);
      expect(out.note).toContain("on this week's flyer");
      expect(calls).toHaveLength(1);
    });

    it("reads the flyer once when none is handed in, and takes the regular row when the offer is over", async () => {
      const table = {
        [`${BASE}${url("H-Milch")}`]: MILK,
        "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json": FLYER,
      };
      const on = fakeGet(table, "");
      const withFlyer = await fetchGlobusRegular(MARKET, wantMilk, on.get, TODAY);
      expect(withFlyer.products).toEqual([]);
      expect(withFlyer.urls).toHaveLength(2);
      const other = flyer([
        { name: FOOD_PAGE, articles: [{ id: "78", title: "Beispiel Nudeln", price: "1,29 €", menge: "500 g" }] },
      ]);
      const after = fakeGet(
        { ...table, "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json": other },
        "",
      );
      const over = await fetchGlobusRegular(MARKET, wantMilk, after.get, TODAY);
      expect(over.products.map((p) => p.id)).toEqual(["4045000000001"]);
      expect(over.products[0].page).toBe("/musterstadt/vorrat/4045000000001/beispiel");
    });

    it("is changed when the flyer is not published (as for the offers) or cannot be read", async () => {
      const none = fakeGet({ [`${BASE}${url("H-Milch")}`]: MILK }, "");
      expect(await fetchGlobusRegular(MARKET, wantMilk, none.get, TODAY)).toMatchObject({
        status: "changed",
        products: [],
      });
      const odd = fakeGet(
        {
          [url("H-Milch")]: MILK,
          "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json": "<html>",
        },
        "",
      );
      expect(await fetchGlobusRegular(MARKET, wantMilk, odd.get, TODAY)).toMatchObject({
        status: "changed",
        products: [],
      });
    });
  });

  describe("a flyer file that is not this week's (Sunday, Monday morning, switched early)", () => {
    const MILK = suggest([
      { id: "4045000000001", name: "Frische H-Milch 3,8% Fett, 1 l", price: "0,89 €", unit: "0,89 € / 1&nbsp;l" },
    ]);
    const FLYER = flyer([
      { name: FOOD_PAGE, articles: [{ id: "78", title: "Beispiel Nudeln", price: "1,29 €", menge: "500 g" }] },
    ]);
    const table = {
      [`${BASE}${url("H-Milch")}`]: MILK,
      "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json": FLYER,
    };
    const wantMilk = [want("milk", "H-Milch", "ml"), want("none", "Qqqxyz")];

    it("asks the flyer first and makes no search, no row and no miss; the run is ok with a note", async () => {
      for (const day of ["2026-12-13", "2026-12-14", "2026-12-06"]) {
        const f = fakeGet(table, "");
        const out = await fetchGlobusRegular(MARKET, wantMilk, f.get, day);
        expect(out).toMatchObject({ status: "ok", products: [], misses: [] });
        expect(out.note).toContain("asked again next time");
        expect(f.calls.map((c) => c.url)).toEqual([
          "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json",
        ]);
      }
    });

    it("reads the file when the rows handed in do not cover the day (last week's, or none)", async () => {
      const rows = [
        {
          id: "78",
          title: "Beispiel Nudeln",
          price: 1.29,
          from: "2026-12-07",
          until: "2026-12-12",
          kind: "offer" as const,
        },
      ];
      const f = fakeGet(table, "");
      const out = await fetchGlobusRegular(MARKET, wantMilk, f.get, "2026-12-13", rows);
      expect(out).toMatchObject({ status: "ok", products: [] });
      expect(f.calls).toHaveLength(1);
      const now = fakeGet(table, "");
      const fresh = await fetchGlobusRegular(MARKET, wantMilk, now.get, "2026-12-13", rows.slice(0, 0));
      expect(fresh.note).toContain("asked again next time");
      expect(now.calls).toHaveLength(1);
    });

    it("is changed for a file older than the gap", async () => {
      const out = await fetchGlobusRegular(MARKET, wantMilk, fakeGet(table, "").get, "2026-12-15");
      expect(out).toMatchObject({ status: "changed", products: [] });
    });
  });

  it("is changed, with no search, when more than a tenth of the flyer's prices are not plausible", async () => {
    const articles = [1, 2, 3].map((n) => ({ id: `${n}`, title: `A${n}`, price: n === 1 ? "9999,00 €" : "1,00 €" }));
    const f = fakeGet(
      {
        "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json": flyer([
          { name: FOOD_PAGE, articles },
        ]),
        [`${BASE}${url("H-Milch")}`]: suggest([{ id: "4045000000001", name: "H-Milch 1 l", price: "0,89 €" }]),
      },
      "",
    );
    const out = await fetchGlobusRegular(MARKET, [want("milk", "H-Milch")], f.get, TODAY);
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(f.calls).toHaveLength(1);
  });

  it("makes no request for an item with no search words", async () => {
    const { get, calls } = fakeGet({}, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "(Klammer)")], get, TODAY, COVER);
    expect(calls).toEqual([]);
    expect(out.misses).toEqual(["a"]);
  });
});
