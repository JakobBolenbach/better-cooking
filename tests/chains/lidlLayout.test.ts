import { describe, expect, it } from "vitest";
import { joinName, MAX_PAGE_ITEMS, pairPage, priceOf, unitOf, validityOf } from "../../src/chains/lidlLayout";
import { belowTile, header, sideTile, SMALL_FONT, t } from "./lidlFixtures";

describe("priceOf", () => {
  it("reads the price tokens of the flyer", () => {
    expect(priceOf("1.89*")).toBe(1.89);
    expect(priceOf("14.99*")).toBe(14.99);
    expect(priceOf("0,45")).toBe(0.45);
    expect(priceOf("–.99")).toBe(0.99);
    expect(priceOf("-.99*")).toBe(0.99);
    expect(priceOf("2.–")).toBe(2);
  });
  it("refuses everything else", () => {
    for (const s of ["-15%", "UVP", "Je 500 g", "1 kg = 3.78", "12", "0.00", "", "1.899", "3.99 €"])
      expect(priceOf(s), s).toBeUndefined();
  });
});

describe("unitOf and validityOf", () => {
  it("reads the unit price per kg or litre", () => {
    expect(unitOf("1 kg = 3.78")).toEqual({ per: "kg", value: 3.78 });
    expect(unitOf("Je 0,75 l; 1 l = 4.52")).toEqual({ per: "l", value: 4.52 });
    expect(unitOf("Je 0,7 l; l = 19.99")).toEqual({ per: "l", value: 19.99 });
    expect(unitOf("100 g = 0.99")).toEqual({ per: "kg", value: 9.9 });
    expect(unitOf("Ursprung: Spanien")).toBeUndefined();
  });
  it("reads the validity of a page", () => {
    expect(validityOf("Ab Mo. 30.11. bis Sa. 5.12.")).toEqual({
      fromMonth: 11,
      fromDay: 30,
      untilMonth: 12,
      untilDay: 5,
    });
    expect(validityOf("Ab So. 22.11. bis Sa. 5.12.")?.fromDay).toBe(22);
    expect(validityOf("Aktionszeitraum: 16.11.–28.12.2026")).toBeUndefined();
    expect(validityOf("Ab Mo. 30.13. bis Sa. 5.12.")).toBeUndefined();
  });
});

describe("pairPage", () => {
  it("pairs a price beside the tile's text with the name, pack and unit price of that tile", () => {
    const page = [
      header(),
      ...sideTile(321, 223, {
        name: ["Fantasie Dattel", "tomaten"],
        small: ["Ursprung: Spanien", "Klasse I", "Je 500 g", "1 kg = 3.78"],
        price: "1.89*",
        priceDx: 52,
      }),
    ];
    const { rows, dropped } = pairPage(page);
    expect(rows).toEqual([
      {
        page: 1,
        name: "Fantasie Datteltomaten",
        price: 1.89,
        pack: "Je 500 g",
        unit: { per: "kg", value: 3.78 },
        appUnit: { per: "kg", value: 3.78 },
        layout: "side",
        origin: true,
        validity: { fromMonth: 11, fromDay: 30, untilMonth: 12, untilDay: 5 },
      },
    ]);
    expect(dropped).toEqual({ noText: 0, ambiguous: 0, unclear: 0, crowded: 0 });
  });

  it("pairs a price under the text block (layout below) and skips the badge between them", () => {
    const { rows } = pairPage([
      ...belowTile(376, 483, {
        name: ["Fantasie Whisky"],
        small: ["40 % vol", "Je 0,7 l", "1 l = 28.56"],
        price: "19.99*",
        badge: "-33%",
      }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Fantasie Whisky",
      price: 19.99,
      layout: "below",
      unit: { per: "l", value: 28.56 },
    });
  });

  it("does not give a price the name of the neighbour above (the wine case): each price takes the tile whose last line stands on its baseline", () => {
    // Two stacked tiles in one column, 22 pt apart, with the real shape: marker digit, brand at x 25, price at x 98 on the last line's baseline.
    const upper = [
      t("1", 16, 628, 8, "g_d0_f230"),
      t("Beispiel", 25, 629, 10, "g_d0_f230"),
      t("Weißer Fantasie,", 14, 641, 10, "g_d0_f230"),
      t("trocken", 14, 652, 10, "g_d0_f233"),
      t("Neuseeland", 14, 663, 8, SMALL_FONT),
      t("Je 0,75 l; 1 l = 4.52", 14, 672, 8, SMALL_FONT),
      t("3.99", 150, 632, 9, "g_d0_f232"),
      t("-15%", 101, 636, 20, "g_d0_f227"),
      t("3.39*", 98, 672, 40, "g_d0_f229"),
    ];
    const lower = [
      t("2", 16, 693, 8, "g_d0_f230"),
      t("Roter Beispiel mit", 25, 694, 10, "g_d0_f230"),
      t("Fantasie QbA,", 14, 706, 10, "g_d0_f230"),
      t("halbtrocken", 14, 717, 10, "g_d0_f233"),
      t("Württemberg/", 14, 728, 8, SMALL_FONT),
      t("Deutschland. Je 1 l", 14, 737, 8, SMALL_FONT),
      t("3.99", 150, 697, 9, "g_d0_f232"),
      t("-17%", 101, 701, 20, "g_d0_f227"),
      t("3.29*", 97, 737, 40, "g_d0_f229"),
    ];
    const { rows } = pairPage([...upper, ...lower]);
    expect(rows.map((r) => [r.name, r.price])).toEqual([
      ["Beispiel Weißer Fantasie, trocken", 3.39],
      ["Roter Beispiel mit Fantasie QbA, halbtrocken", 3.29],
    ]);
    expect(rows[0].unit).toEqual({ per: "l", value: 4.52 });
    expect(rows[1].pack).toBe("Je 1 l");
  });

  it("takes a 'Mit Lidl Plus' price as an app price and keeps UVP, earlier prices and badges out", () => {
    const { rows } = pairPage([
      ...sideTile(321, 223, {
        name: ["Fantasie Dattel", "tomaten"],
        small: ["Ursprung: Spanien", "Je 500 g", "1 kg = 3.78"],
        price: "1.89*",
        priceDx: 52,
      }),
      t("Mit Lidl Plus", 377, 190, 7, "g_d0_f63"),
      t("UVP", 330, 190, 9, "g_d0_f232"),
      t("2.59", 330, 199, 9, "g_d0_f232"),
      t("-30%", 380, 200, 20, "g_d0_f227"),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].appPrice).toBe(1.89);
    expect(rows[0].price).toBeUndefined();
    expect(rows[0].name).toBe("Fantasie Datteltomaten");
  });

  it("reads a tile with a printed normal price: the small normal price and the big Lidl Plus price, each with its own unit price", () => {
    const { rows } = pairPage([
      t("Beispiel Knabber", 168, 661),
      t("snacks", 168, 672),
      t("Versch.", 168, 683, 8, SMALL_FONT),
      t("Sorten.", 168, 692, 8, SMALL_FONT),
      t("Je 150 g", 168, 701, 8, SMALL_FONT),
      t("1 kg = 5.00", 168, 710, 8, SMALL_FONT),
      t("Normalpreis:", 168, 719, 8, SMALL_FONT),
      t("0.85", 168, 728, 8, SMALL_FONT),
      t("1 kg = 5.67", 168, 737, 8, SMALL_FONT),
      t("Mit Lidl Plus", 214, 685, 7, "g_d0_f35"),
      t("-11%", 214, 701, 20, "g_d0_f31"),
      t("0.75*", 210, 737, 40, "g_d0_f34"),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Beispiel Knabbersnacks",
      price: 0.85,
      unit: { per: "kg", value: 5.67 },
      appPrice: 0.75,
      appUnit: { per: "kg", value: 5 },
      pack: "Je 150 g",
    });
  });

  it("drops a tile with a printed normal price when its big price is not labelled as a Lidl Plus price", () => {
    const { rows, dropped } = pairPage([
      t("Beispiel Knabber", 168, 692),
      t("Je 150 g", 168, 701, 8, SMALL_FONT),
      t("Normalpreis:", 168, 719, 8, SMALL_FONT),
      t("0.85", 168, 728, 8, SMALL_FONT),
      t("1 kg = 5.67", 168, 737, 8, SMALL_FONT),
      t("0.75*", 210, 737, 40, "g_d0_f34"),
    ]);
    expect(rows).toHaveLength(0);
    expect(dropped.unclear).toBe(1);
  });

  it("gives a tile two prices when one is a Lidl Plus price and one is not", () => {
    const tile = sideTile(14, 391, {
      name: ["Fantasie Melone"],
      small: ["Ursprung: Brasilien", "Je 1 kg"],
      price: "1.99*",
      priceDx: 67,
    });
    const { rows } = pairPage([
      ...tile,
      t("Mit Lidl Plus", 130, 380, 7, "g_d0_f63"),
      t("1.49*", 128, 410, 40, "g_d0_f229"),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].price).toBe(1.99);
    expect(rows[0].appPrice).toBe(1.49);
  });

  it("drops a block that two plain prices claim, and a price without any text", () => {
    const tile = sideTile(14, 391, { name: ["Fantasie Melone"], small: ["Je 1 kg"], price: "1.99*", priceDx: 67 });
    const two = pairPage([...tile, t("2.49*", 120, 400, 40, "g_d0_f229"), t("3.49*", 400, 20, 40, "g_d0_f229")]);
    expect(two.rows).toHaveLength(0);
    expect(two.dropped.ambiguous + two.dropped.noText).toBeGreaterThan(0);
  });

  it("drops a block without a readable name", () => {
    const { rows, dropped } = pairPage([t("Je 500 g", 14, 100, 8, SMALL_FONT), t("1.99*", 70, 100, 40, "g_d0_f229")]);
    expect(rows).toHaveLength(0);
    expect(dropped.unclear).toBe(1);
  });

  it("joins a hyphenated name without a space and ignores digits that mark a footnote", () => {
    const { rows } = pairPage([
      t("3", 16, 99, 8, "g_d0_f230"),
      t("Bio Zucchini-", 14, 100, 10),
      t("sticks", 14, 111, 10),
      t("Je 250 g", 14, 120, 8, SMALL_FONT),
      t("0.99*", 70, 120, 40, "g_d0_f229"),
    ]);
    expect(rows[0].name).toBe("Bio Zucchini-sticks");
  });

  it("ignores hostile text: control characters are removed later, markup stays text, nothing here throws", () => {
    const { rows } = pairPage([
      t("<script>[[x]]| # ", 14, 100, 10),
      t("Je 1 kg", 14, 111, 8, SMALL_FONT),
      t("1.00*", 70, 111, 40, "g_d0_f229"),
    ]);
    expect(rows[0].name).toContain("script");
  });
});

describe("joinName", () => {
  it("joins a word broken at a hyphen without a space and keeps the hyphen", () => {
    expect(joinName(["Beispiel Hähnchen-", "Brustfilets"])).toBe("Beispiel Hähnchen-Brustfilets");
    expect(joinName(["Fantasie GE-", "LATI"])).toBe("Fantasie GE-LATI");
    expect(joinName(["Beispiel Salat-", "mix"])).toBe("Beispiel Salat-mix");
  });
  it("joins the lower case rest of a broken compound and keeps separate parts apart", () => {
    expect(joinName(["Beispiel Weihnachts", "mann"])).toBe("Beispiel Weihnachtsmann");
    expect(joinName(["Fantasie Ziegen", "frischkäse"])).toBe("Fantasie Ziegenfrischkäse");
    expect(joinName(["Fantasie Pizza", "mit"])).toBe("Fantasie Pizza mit");
    expect(joinName(["Beispiel Kaffee", "ganze Bohnen"])).toBe("Beispiel Kaffee ganze Bohnen");
    expect(joinName(["Beispiel Paprika", "Mix"])).toBe("Beispiel Paprika Mix");
    expect(joinName(["Fantasie Riegel 3", "x"])).toBe("Fantasie Riegel 3 x");
  });
});

describe("pairPage on a crowded page", () => {
  it("skips a page with more items than the limit and counts its price tokens instead of pairing it", () => {
    const filler = Array.from({ length: MAX_PAGE_ITEMS }, (_, i) =>
      t(`Text ${i}`, (i % 40) * 11, Math.floor(i / 40) * 11),
    );
    const { rows, dropped } = pairPage([...filler, t("1.99*", 100, 300, 40)]);
    expect(rows).toEqual([]);
    expect(dropped.crowded).toBe(1);
  });
});
