import { describe, expect, it } from "vitest";
import { fetchAldiSuedOffers } from "../../src/chains/aldiSued";
import { ORIGIN, parseFlyerPage, parseSpreadRanges } from "../../src/chains/aldiSuedData";
import { parseHotspots } from "../../src/chains/aldiSuedRows";
import { fakeGet } from "./fakeGet";
import { CLEMENTINEN, flyerPage, hotspots, REIS, runTable, THIS, TOKEN, type FxProduct } from "./aldiSuedFixtures";

const WEEK = { from: "2026-11-30", until: "2026-12-05" };

/** Control, zero-width and bidirectional characters. */
function hidden(text: string): boolean {
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (
      c < 0x20 ||
      (c >= 0x7f && c <= 0x9f) ||
      (c >= 0x200b && c <= 0x200f) ||
      (c >= 0x2028 && c <= 0x202e) ||
      (c >= 0x2066 && c <= 0x2069)
    )
      return true;
  }
  return false;
}

const HOSTILE_TITLES = [
  "<script>alert(1)</script>Brot",
  "Käse | Preis | 0,01",
  "[[Geheim]] Tomaten",
  "# Überschrift\n- [ ] Aufgabe",
  "Zeile\r\nzwei\u0000drei‮umgekehrt​",
  "x".repeat(5000),
  "![img](http://evil.example/a.png)",
  "`code` ``zwei`` ```drei",
];

const rowsOf = (items: FxProduct[]) => parseHotspots(hotspots(items), WEEK, false, new Set());

describe("hostile text", () => {
  const items = HOSTILE_TITLES.map((title, i) => ({
    ...REIS,
    title,
    brand: title,
    webshopIdentifier: `id-${i}`,
    customLabel2: title,
    customLabel9: "kg-Preis 2.19",
    productType: `${title} - Reis`,
  }));
  const read = rowsOf(items);

  it("returns plain one-line texts of limited length", () => {
    expect(read.products).toHaveLength(HOSTILE_TITLES.length);
    for (const row of read.products) {
      for (const text of [
        row.title,
        row.brand ?? "",
        row.sizeText ?? "",
        row.unitPriceText ?? "",
        row.category ?? "",
      ]) {
        expect(hidden(text)).toBe(false);
        expect(text).not.toMatch(/[\n\r<>]/);
      }
      expect(row.title.length).toBeLessThanOrEqual(120);
      expect((row.brand ?? "").length).toBeLessThanOrEqual(60);
      expect((row.sizeText ?? "").length).toBeLessThanOrEqual(60);
      expect((row.category ?? "").length).toBeLessThanOrEqual(60);
    }
    expect(read.products[0].title).toBe("alert(1) Brot");
  });

  it("keeps no address of an image or a page", () => {
    expect(JSON.stringify(read.products)).not.toMatch(/photo|webshopUrl|aldi-assets/);
  });
});

describe("hostile numbers", () => {
  const bad: unknown[] = [
    1e9,
    "99999999",
    "-1",
    0,
    "0",
    "abc",
    "1e5",
    "NaN",
    null,
    {},
    [],
    true,
    "4,89,3",
    "0x10",
    "1 2",
  ];

  it("drops a row whose price or offer price is not plausible, and counts it", () => {
    for (const value of bad) {
      const a = rowsOf([{ ...CLEMENTINEN, price: value }]);
      expect(a.products).toHaveLength(0);
      expect(a.implausible).toBe(1);
      // No discounted price at all (null) is an offer at the price; anything else that is not a plausible price drops the row.
      if (value === null) continue;
      const b = rowsOf([{ ...CLEMENTINEN, discountedPrice: value }]);
      expect(b.products).toHaveLength(0);
      expect(b.implausible).toBe(1);
    }
  });

  it("reads a price as a number or as a text with a point or a comma, no other", () => {
    expect(rowsOf([{ ...REIS, price: 2.19 }]).products[0].price).toBe(2.19);
    expect(rowsOf([{ ...REIS, price: "2,19" }]).products[0].price).toBe(2.19);
    expect(rowsOf([{ ...REIS, price: " 2.199 " }]).products[0].price).toBe(2.2);
  });

  it("takes no earlier price that is not above the offer, and a deposit only when plausible", () => {
    expect(rowsOf([{ ...CLEMENTINEN, price: "1.00", discountedPrice: "1.29" }]).products[0]).toMatchObject({
      price: 1.29,
    });
    expect(rowsOf([{ ...CLEMENTINEN, price: "1.00", discountedPrice: "1.29" }]).products[0].earlier).toBeUndefined();
    expect(
      rowsOf([{ ...CLEMENTINEN, customLabel9: "l-Preis 1.29; zzgl. Pfand 99999" }]).products[0].deposit,
    ).toBeUndefined();
  });

  it("ends the run as changed when more than a tenth of the prices are not plausible", async () => {
    const items = [...Array.from({ length: 8 }, () => REIS), { ...REIS, price: 1e9 }, { ...REIS, price: "x" }].map(
      (p, i) => ({
        ...p,
        webshopIdentifier: `n-${i}`,
      }),
    );
    const out = await fetchAldiSuedOffers(fakeGet(runTable(["1"], [items]), ORIGIN).get, "2026-12-02");
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
  });
});

describe("missing fields and odd shapes", () => {
  it("drops rows without a title, an id or a price, and tolerates every other field missing", () => {
    expect(rowsOf([{ ...REIS, title: undefined }]).products).toHaveLength(0);
    expect(rowsOf([{ ...REIS, title: "   " }]).products).toHaveLength(0);
    expect(rowsOf([{ ...REIS, webshopIdentifier: undefined, id: undefined }]).implausible).toBe(1);
    expect(rowsOf([{ ...REIS, price: undefined }]).products).toHaveLength(0);
    const bare = rowsOf([
      { title: "Nackte Nudeln", price: "1.99", webshopIdentifier: "b1", productType: "Nährmittel - Teigwaren" },
    ]);
    expect(bare.products[0]).toEqual({
      id: "b1",
      title: "Nackte Nudeln",
      price: 1.99,
      from: "2026-11-30",
      until: "2026-12-05",
      category: "Nährmittel - Teigwaren",
      kind: "offer",
    });
  });

  it("falls back to the numeric id when there is no webshop identifier", () => {
    expect(rowsOf([{ ...REIS, webshopIdentifier: undefined, id: 12345 }]).products[0].id).toBe("12345");
  });

  it("skips hotspots and products of a wrong shape", () => {
    const text = JSON.stringify([
      null,
      1,
      "x",
      { type: "product", products: "no" },
      { type: "product", products: [null, 5, "a", { price: "1.00" }, { title: "Ohne Preis" }] },
      { type: "product" },
    ]);
    expect(parseHotspots(text, WEEK, false, new Set())).toMatchObject({ shaped: true, products: [], implausible: 0 });
  });

  it("does not read more than the caps allow", () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ ...REIS, webshopIdentifier: `m-${i}` }));
    expect(rowsOf(many).products.length).toBeLessThanOrEqual(400);
    const ranges = Array.from({ length: 200 }, (_, i) => ({ pages: [{ number: i + 1 }] }));
    expect(parseSpreadRanges(JSON.stringify(ranges))?.length).toBeLessThanOrEqual(60);
  });

  it("does not take a page of another shape for a flyer", () => {
    const evil = flyerPage(THIS.slug, TOKEN).replace("prospekt.aldi-sued.de", "evil.example");
    expect(parseFlyerPage(evil)).toBeNull();
    expect(parseFlyerPage(flyerPage(THIS.slug, '"><script>x</script>'))).toBeNull();
  });

  it("ignores a category that looks like markup and still decides food by it", () => {
    expect(rowsOf([{ ...REIS, productType: "<b>Spielwaren</b> - Plüsch" }]).products).toHaveLength(0);
    expect(rowsOf([{ ...REIS, productType: "Sport/Camping/Freizeit - Grillen" }]).products).toHaveLength(0);
    expect(rowsOf([{ ...REIS, productType: "Saisonartikel Süßwaren - Weihnachten" }]).products).toHaveLength(1);
  });
});
