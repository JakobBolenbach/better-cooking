import { describe, expect, it } from "vitest";
import { fetchGlobusRegular, parseSuggest, searchTerm } from "../../src/chains/globusRegular";
import { FetchFailure, type Market, type WantedItem } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { suggest } from "./globusFixtures";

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
    expect(none).toEqual([]);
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

describe("searchTerm", () => {
  it("drops bracketed text and caps the length", () => {
    expect(searchTerm("Tomaten (Dose) [bio]")).toBe("Tomaten");
    expect(searchTerm("rote Zwiebeln")).toBe("rote Zwiebeln");
    expect(searchTerm("(nur Klammer)")).toBe("");
    expect(searchTerm("x".repeat(200))).toHaveLength(60);
  });
});

describe("fetchGlobusRegular", () => {
  it("makes one request per item, links items to the best matches and reports misses", async () => {
    const { get, calls } = fakeGet(
      { [url("Butter")]: BUTTER, [url("Zwiebeln")]: ZWIEBELN, [url("Safran")]: suggest([]) },
      BASE,
    );
    const out = await fetchGlobusRegular(
      MARKET,
      [want("butter", "Butter"), want("zw", "Zwiebeln"), want("saf", "Safran")],
      get,
    );
    expect(out.status).toBe("ok");
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/musterstadt/suggest?search=Butter`,
      `${BASE}/musterstadt/suggest?search=Zwiebeln`,
      `${BASE}/musterstadt/suggest?search=Safran`,
    ]);
    expect(out.items?.butter?.[0]).toBe("4000000000011");
    expect(out.items?.butter).not.toContain("4000000000035");
    expect(out.items?.zw).toEqual(["2070000092501"]);
    expect(out.misses).toEqual(["saf"]);
    expect(out.products.every((p) => p.kind === "regular")).toBe(true);
    expect(new Set(out.products.map((p) => p.id)).size).toBe(out.products.length);
    expect(out.urls).toEqual(calls.map((c) => c.url));
  });

  it("writes a product once when it fits two items", async () => {
    const { get } = fakeGet({ [url("Butter")]: BUTTER, [url("Markenbutter")]: BUTTER }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Markenbutter")], get);
    const ids = out.products.map((p) => p.id);
    expect(ids.filter((i) => i === "4000000000011")).toHaveLength(1);
    expect(out.items?.a).toContain("4000000000011");
    expect(out.items?.b).toContain("4000000000011");
  });

  it("encodes the search words and sends nothing else from the item", async () => {
    const { get, calls } = fakeGet({}, BASE);
    await fetchGlobusRegular(MARKET, [want("t", "Tomaten & Gurken (Dose) /x?y=1#z")], get);
    expect(calls[0].url).toBe(`${BASE}/musterstadt/suggest?search=Tomaten%20%26%20Gurken%20%2Fx%3Fy%3D1%23z`);
    expect(new URL(calls[0].url).host).toBe("produkte.globus.de");
    expect(calls[0].options).toBeUndefined();
  });

  it("builds no address from a market id of another shape", async () => {
    const { get, calls } = fakeGet({}, BASE);
    const out = await fetchGlobusRegular({ ...MARKET, id: "mus/../evil" }, [want("a", "Butter")], get);
    expect(out).toMatchObject({ status: "error", products: [] });
    expect((await fetchGlobusRegular(null, [want("a", "Butter")], get)).status).toBe("error");
    expect(calls).toEqual([]);
  });

  it("is changed when the answers have no product list, and writes no misses then", async () => {
    const { get } = fakeGet({ [url("Butter")]: "<html>Wartung</html>", [url("Mehl")]: "<html>Wartung</html>" }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl"), want("c", "Salz")], get);
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(out.misses).toBeUndefined();
  });

  it("does not make an unreadable answer a miss when others are readable", async () => {
    const { get } = fakeGet({ [url("Butter")]: BUTTER }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], get);
    expect(out.status).toBe("ok");
    expect(out.misses).toEqual([]);
  });

  it("keeps what it read when the limit is reached, and nothing when blocked", async () => {
    const limit = fakeGet({ [url("Butter")]: BUTTER, [url("Mehl")]: new FetchFailure("limit", "100 requests") }, BASE);
    const partial = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], limit.get);
    expect(partial.status).toBe("partial");
    expect(partial.products.length).toBeGreaterThan(0);
    expect(partial.items?.a?.length).toBeGreaterThan(0);
    const blocked = fakeGet({ [url("Butter")]: BUTTER, [url("Mehl")]: new FetchFailure("blocked", "429") }, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "Butter"), want("b", "Mehl")], blocked.get);
    expect(out).toMatchObject({ status: "blocked", products: [] });
    expect(out.items).toBeUndefined();
  });

  it("makes no request for an item with no search words", async () => {
    const { get, calls } = fakeGet({}, BASE);
    const out = await fetchGlobusRegular(MARKET, [want("a", "(Klammer)")], get);
    expect(calls).toEqual([]);
    expect(out.misses).toEqual(["a"]);
  });
});
