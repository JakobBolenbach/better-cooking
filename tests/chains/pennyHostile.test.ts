import { describe, expect, it } from "vitest";
import { fetchPennyOffers } from "../../src/chains/penny";
import { parseMarkets } from "../../src/chains/pennyMarkets";
import { parsePennyOffers } from "../../src/chains/pennyOffers";
import { applyTiles, parseTiles } from "../../src/chains/pennyRest";
import type { Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { marketList, offersPage, tilesJson, type FxOffer } from "./pennyFixtures";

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

const HOSTILE_NAMES = [
  "<script>alert(1)</script>Brot",
  "Käse | Preis | 0,01",
  "[[Geheim]] Tomaten",
  "# Überschrift\n- [ ] Aufgabe",
  "Zeile\r\nzwei\u0000drei\u202eumgekehrt\u200b",
  "x".repeat(5000),
  "![img](http://evil.example/a.png)",
];

function hostileOffers(): FxOffer[] {
  return HOSTILE_NAMES.map((name, i) => ({
    slug: `produkt-${i}`,
    name,
    description: i === 1 ? "je 1 kg | [[x]]\n# h (1 kg = 2.00)" : "je 500 g",
    price: "1.99",
  }));
}

describe("hostile offers page", () => {
  const page = parsePennyOffers(offersPage([{ name: "top-angebote", offers: hostileOffers() }]), false)!;

  it("returns plain one-line texts of limited length", () => {
    expect(page.offers).toHaveLength(HOSTILE_NAMES.length);
    for (const { row } of page.offers) {
      for (const text of [row.title, row.sizeText ?? "", row.unitPriceText ?? "", row.category ?? ""]) {
        expect(hidden(text)).toBe(false);
        expect(text).not.toMatch(/[\n\r<>]/);
      }
      expect(row.title.length).toBeLessThanOrEqual(120);
      expect((row.sizeText ?? "").length).toBeLessThanOrEqual(60);
    }
    expect(page.offers[0].row.title).toBe("alert(1) Brot");
  });

  it("does not run script text and carries no address", () => {
    // Page text stays text (a note's writer defuses links in titles); no field of its own carries an address.
    expect(JSON.stringify(page.offers.map(({ row: { title: _title, ...rest } }) => rest))).not.toMatch(
      /https?:|evil\.example/,
    );
  });

  it("ignores prices that are no plain prices", () => {
    const prices = [
      "NaN",
      "Infinity",
      "1e3",
      "-5",
      "0",
      "0.00",
      "99999",
      "1,000.00",
      "<b>1</b>",
      "1.99 1.99",
      "",
      "9".repeat(30),
    ];
    const html = offersPage([
      {
        name: "top-angebote",
        offers: [
          ...prices.map((price, i) => ({ slug: `p${i}`, name: `Name ${i}`, price })),
          { slug: "gut", name: "Gut", price: "1.00" },
        ],
      },
    ]);
    const p = parsePennyOffers(html, false)!;
    expect(p.offers.map((o) => o.row.id)).toEqual(["gut"]);
    expect(p.implausible).toBe(prices.length);
  });

  it("takes dates only if they are real days", () => {
    const html = offersPage([
      {
        name: "top-angebote",
        offers: [
          { slug: "a", name: "A", price: "1", from: "2026-02-31", until: "morgen" },
          { slug: "b", name: "B", price: "1", from: "2026-12-01", until: "2026-12-05" },
        ],
      },
    ]);
    const p = parsePennyOffers(html, false)!;
    expect(p.offers[0].row.from).toBeUndefined();
    expect(p.offers[0].row.until).toBeUndefined();
    expect(p.offers[1].row).toMatchObject({ from: "2026-12-01", until: "2026-12-05" });
  });

  it("builds ids only from slugs that are safe, and keeps a category that is no safe address part out of the REST call", () => {
    const html = offersPage([
      {
        name: "../../geheim",
        offers: [
          { slug: "ok", name: "Ok", price: "1", app: true },
          { slug: "x", name: "Bad slug", price: "1", url: "https://www.penny.de/angebote/a/b c%0d" },
          { slug: "y", name: "Bad slug 2", price: "1", url: "javascript:alert(1)" },
        ],
      },
    ]);
    const p = parsePennyOffers(html, false)!;
    expect(p.offers.map((o) => o.row.id)).toEqual(["ok"]);
    expect(p.offers[0].category).toBe("");
  });

  it("reads a page of repeated script and section openings in linear time", () => {
    const html =
      "<script ".repeat(60000) +
      "<section ".repeat(60000) +
      '<script type="application/ld+json">{"@graph":[]}</script>';
    const t = Date.now();
    expect(parsePennyOffers(html, false)).toBeNull();
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it("stops at the product limit", () => {
    const many: FxOffer[] = Array.from({ length: 2500 }, (_, i) => ({
      slug: `p${i}`,
      name: `Name ${i}`,
      price: "1.00",
    }));
    const p = parsePennyOffers(offersPage([{ name: "top-angebote", offers: many }]), false)!;
    expect(p.offers.length).toBeLessThanOrEqual(2000);
  });

  it("survives JSON-LD that is broken, deep or of the wrong shape", () => {
    const html = `<script type="application/ld+json">{"@graph":[{"@type":"OfferCatalog","itemListElement":[null,5,"x",{"item":{"offers":null}},{"item":{"name":"A","offers":{"price":"1"}}}]}]}</script>
<script type="application/ld+json">{not json</script><script type="application/ld+json">[[[[[[[[[[1]]]]]]]]]]</script>`;
    expect(parsePennyOffers(html, false)).toMatchObject({ offers: [] });
  });
});

describe("hostile tiles", () => {
  it("keeps only plain facts of a tile", () => {
    const text = JSON.stringify({
      offerTiles: [
        {
          title: "<script>x</script>",
          type: "food",
          price: "1.99",
          benefitPrice: "<img>",
          basePrice: "(1 kg = 5.00); DROP",
          originalPrice: "1e9",
          originalPriceType: "striketrough",
          linkHref: "/angebote/top-angebote/ok",
        },
        { price: "1.00", linkHref: "javascript:alert(1)" },
        { price: "1.00", linkHref: "/angebote/top-angebote/a b" },
        { price: "1.00" },
      ],
    });
    const tiles = parseTiles(text, "top-angebote")!;
    expect([...tiles.entries()]).toEqual([["top-angebote/ok", { price: 1.99, nonFood: false }]]);
  });

  it("does not let a tile change an offer's title, id or days", () => {
    const page = parsePennyOffers(
      offersPage([{ name: "top-angebote", offers: [{ slug: "ok", name: "Ok", price: "1", app: true }] }]),
      false,
    )!;
    const tiles = parseTiles(
      tilesJson([
        { slug: "ok", category: "top-angebote", title: "# Evil | [[x]]", price: "2.00", benefitPrice: "1.00" },
      ]),
      "top-angebote",
    )!;
    const row = applyTiles(page.offers, tiles)[0].row;
    expect(row).toMatchObject({ id: "ok", title: "Ok", price: 2, appPrice: 1 });
  });

  it("refuses a category that is not a safe address part", () => {
    expect(parseTiles('{"offerTiles":[]}', "a/b")).toBeNull();
    expect(parseTiles('{"offerTiles":[]}', "")).toBeNull();
  });
});

describe("hostile market list", () => {
  it("returns plain labels and only safe ids and regions", () => {
    const text = marketList([
      { id: "123456", name: "Penny | [[x]]\n# y", street: "<b>Weg</b> 1", zip: "50668", city: "Köln\u202e" },
      { id: "123457", name: "x".repeat(500), zip: "50668", city: "Köln" },
    ]);
    const m = parseMarkets(text);
    expect(m).toHaveLength(2);
    for (const x of m) {
      expect(hidden(x.label)).toBe(false);
      expect(x.label).not.toMatch(/[<>]/);
      expect(x.label.length).toBeLessThanOrEqual(200);
    }
  });

  it("reads a long list but stops at the limit", () => {
    const text = JSON.stringify(
      Array.from({ length: 9000 }, (_, i) => ({
        wwIdent: String(100000 + i),
        sellingRegion: "15A-02-35",
        zipCode: "50668",
        city: "Köln",
      })),
    );
    expect(parseMarkets(text).length).toBe(6000);
  });
});

describe("hostile run", () => {
  it("does not follow addresses of the page: only fixed paths of the host are requested", async () => {
    const market: Market = { chain: "penny", id: "1", label: "x", region: "15A-02-35" };
    const page = offersPage([
      {
        name: "top-angebote",
        offers: [
          { slug: "ok", name: "Ok", price: "1", app: true, url: "https://evil.example/angebote/top-angebote/ok" },
        ],
      },
    ]);
    const fake = fakeGet({ "/angebote/2026-49/15A-02-35": page }, "https://www.penny.de");
    await fetchPennyOffers(market, fake.get, "2026-12-02");
    for (const c of fake.calls)
      expect(c.url).toMatch(
        /^https:\/\/www\.penny\.de\/(angebote\/2026-\d\d\/15A-02-35|\.rest\/offers\/by-category\/2026-49\/top-angebote\?region=15A-02-35)$/,
      );
  });
});
