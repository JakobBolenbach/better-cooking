import { describe, expect, it } from "vitest";
import { fristo } from "../../src/chains/fristo";
import { parseFristoMarkets, scanRows } from "../../src/chains/fristoMarkets";
import { canonicalSlug, detailPath } from "../../src/chains/fristoData";
import { parseMarketPage, plainPage } from "../../src/chains/fristoPage";
import type { Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { finderPage, marketPage, MARKETS, type FxBox } from "./fristoFixtures";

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

const NAMES = [
  "<script>alert(1)</script>Wasser",
  "Käse | Preis | 0,01",
  "[[Geheim]] Cola",
  "# Überschrift\n- [ ] Aufgabe",
  "Zeile\r\nzwei\u0000drei‮umgekehrt​",
  "x".repeat(5000),
  "![img](http://evil.example/a.png)",
];

const boxes = (): FxBox[] =>
  NAMES.map((name, i) => ({
    brand: name,
    name: NAMES[(i + 1) % NAMES.length],
    line: i === 1 ? "6x 1,0 l | [[x]] | 2,40 € Pfand | # h" : "6x 1,0 l | 0,92 €/l",
    price: "5,49 &euro;",
  }));

describe("hostile market page", () => {
  const page = parseMarketPage(marketPage({ permanent: boxes() }));

  it("returns plain one-line texts of limited length", () => {
    expect(page.permanent).toHaveLength(NAMES.length);
    for (const p of page.permanent) {
      for (const t of [p.title, p.brand ?? "", p.sizeText ?? "", p.unitPriceText ?? "", p.id]) {
        expect(t).not.toMatch(/[\r\n<>]/);
        expect(hidden(t)).toBe(false);
      }
      expect(p.title.length).toBeLessThanOrEqual(120);
      expect((p.brand ?? "").length).toBeLessThanOrEqual(60);
      expect(p.id).toMatch(/^p-[a-z0-9-]{0,48}(?:-\d+)?$/);
      expect(Object.keys(p).sort()).not.toContain("image");
    }
  });
  it("takes nothing from a line that is not exactly a pack, a unit price, a deposit or a validity", () => {
    const p = page.permanent[1];
    expect(p.sizeText).toBe("6x 1,0 l");
    expect(p.deposit).toBe(2.4);
    expect(p.unitPriceText).toBeUndefined();
  });
  it("accepts only strict prices: no 0, no huge, no text, no pipes", () => {
    for (const price of ["0,00 &euro;", "9999,99 &euro;", "gratis", "5,49 | 6,49 &euro;", "<b>5,49</b> &euro;x", ""]) {
      const p = parseMarketPage(marketPage({ permanent: [{ brand: "A", name: "B", line: "1 l", price }] }));
      expect(p.permanent).toEqual([]);
    }
  });
  it("reads at most 120 boxes of a section", () => {
    const many = Array.from({ length: 400 }, (_, i) => ({
      brand: `A${i}`,
      name: "B",
      line: "1 l",
      price: "1,00 &euro;",
    }));
    expect(parseMarketPage(marketPage({ permanent: many })).permanent).toHaveLength(120);
  });
  it("a product-like box after the sections or in a script is not read", () => {
    const p = parseMarketPage(
      marketPage({
        extra:
          '<script>var x=\'<div class="product"><h3>X</h3><h4>Y</h4><div class="product-price">1,00 &euro;</div>\';</script><!-- <div class="product"><h3>Z</h3><h4>Y</h4><div class="product-price">1,00 &euro;</div> -->',
      }),
    );
    expect(p.permanent).toHaveLength(6);
  });
  it("reads pages made of unclosed openers in linear time", () => {
    const n = 200_000;
    const t0 = Date.now();
    for (const piece of [
      "<script ",
      "<!--",
      "<h2 ",
      '<div class="product ',
      "<h3 ",
      '<link rel="canonical" ',
      "<script>",
    ]) {
      const bomb = `<main>${piece.repeat(n)}`;
      parseMarketPage(bomb);
      canonicalSlug(bomb);
      parseMarketPage(`<h2>Auf Dauer günstig</h2>${'<div class="product"><h3 '.repeat(n)}`);
      parseMarketPage(`<h2>Auf Dauer günstig</h2><div class="product">${piece.repeat(n)}`);
    }
    expect(Date.now() - t0).toBeLessThan(3000);
  });
  it("reads boxes of closed openers without closers in linear time, on a page as large as the response cap", () => {
    const cap = 8 * 1024 * 1024;
    const t0 = Date.now();
    for (const piece of ["<h3>", "<h4>", '<div class="product-text"><p>', '<div class="product-price">']) {
      const box = `<div class="product">${piece.repeat(Math.ceil(5000 / piece.length))}`;
      parseMarketPage(`<h2>Auf Dauer günstig</h2>${box.repeat(Math.ceil(cap / box.length))}`);
      parseMarketPage(`<h2>Auf Dauer günstig</h2><div class="product">${piece.repeat(Math.ceil(cap / piece.length))}`);
    }
    expect(Date.now() - t0).toBeLessThan(3000);
  });
  it("a canonical link inside a comment or a script does not decide about the market", () => {
    const bait = '<!-- <link rel="canonical" href="https://www.fristo.de/angebote-maerkte/marktfinder/"> -->';
    const script = '<script>var t=\'<link rel="canonical" href="https://www.fristo.de/x">\';</script>';
    for (const decoy of [bait, script]) {
      const html = `<head>${decoy}<link rel="canonical" href="https://www.fristo.de${detailPath(MARKETS[0].slug)}"></head>`;
      expect(canonicalSlug(plainPage(html))).toBe(MARKETS[0].slug);
    }
  });
  it("still reads the sections around an unclosed script or comment (the browser drops the rest)", () => {
    expect(parseMarketPage(marketPage({ extra: "<script>var a=1;" })).permanent).toHaveLength(6);
    expect(parseMarketPage(marketPage({ extra: "<!-- open" })).permanent).toHaveLength(6);
  });
  it("does not hang on a huge page without sections", () => {
    const t0 = Date.now();
    parseMarketPage(`<main>${'<div class="product"><h3>'.repeat(50_000)}</main>`);
    parseMarketPage(`<h2>${"x".repeat(200_000)}`);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe("hostile market list", () => {
  it("never evaluates the script and reads strings only", () => {
    const hit = (globalThis as { __fristo?: number }).__fristo;
    const rows = scanRows("marketslist=[[(globalThis.__fristo=1),'a']]");
    expect(rows).toBeNull();
    expect((globalThis as { __fristo?: number }).__fristo).toBe(hit);
  });
  it("cleans names, drops a bad postcode and keeps nothing from the route link", () => {
    const list = parseFristoMarkets(
      finderPage([
        { ...MARKETS[0], name: "<b>FRISTO</b>‮ Markt [[x]]", street: "Weg\n1", zip: "7a239", city: "Ort | 2" },
      ]),
    )!;
    expect(list[0].zip).toBeUndefined();
    expect(hidden(list[0].label)).toBe(false);
    expect(list[0].label).not.toMatch(/[<>\n]/);
  });
  it("does not run away on an unclosed string or a deeply odd list", () => {
    expect(scanRows(`marketslist=[['${"a".repeat(100_000)}`)).toBeNull();
    expect(scanRows(`marketslist=[${"[".repeat(1000)}`)).toBeNull();
    expect(scanRows(`marketslist=[[${"1,".repeat(10)}]${",[1]".repeat(3000)}]`)).toBeNull();
  });
});

describe("hostile market ids", () => {
  it("a market id from an edited note never reaches the address", async () => {
    const { get, calls } = fakeGet({}, "https://www.fristo.de");
    for (const id of ["1/x?id=3", "1/../../typo3/", "1/a%2fb", "1/a b", "1//x", "1/x/", "99999999/x-y", "1/x-y#z"]) {
      const m: Market = { chain: "fristo", id, label: "" };
      expect((await fristo.fetchOffers(m, get, "2026-12-02")).status).toBe("error");
    }
    expect(calls).toHaveLength(0);
  });
});
