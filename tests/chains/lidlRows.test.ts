import { describe, expect, it } from "vitest";
import { packQuantity, parseFlyer, summaryNote, validityDays } from "../../src/chains/lidlRows";
import { belowTile, header, producePage, sideTile, SMALL_FONT, t } from "./lidlFixtures";

const WEEK = { from: "2026-11-30", until: "2026-12-05" };

describe("packQuantity", () => {
  it("reads packs in kilograms or litres", () => {
    expect(packQuantity("Je 500 g")).toEqual({ per: "kg", amount: 0.5 });
    expect(packQuantity("Je 0,75 l")).toEqual({ per: "l", amount: 0.75 });
    expect(packQuantity("Je 2x 90 g")?.amount).toBeCloseTo(0.18);
    expect(packQuantity("Je 4 x 125 g")?.amount).toBeCloseTo(0.5);
    expect(packQuantity("Je 600 ml")).toEqual({ per: "l", amount: 0.6 });
  });
  it("gives nothing for pieces, bunches and no pack", () => {
    for (const p of ["Je Bund", "Je 2 Stück", "Je Topf", undefined]) expect(packQuantity(p), String(p)).toBeUndefined();
  });
});

describe("validityDays", () => {
  it("puts a span over New Year on the years next to the week, also for the week before it", () => {
    const before = { from: "2026-12-21", until: "2026-12-26" };
    expect(validityDays({ fromMonth: 12, fromDay: 28, untilMonth: 1, untilDay: 2 }, before)).toEqual({
      from: "2026-12-28",
      until: "2027-01-02",
    });
    const after = { from: "2026-12-28", until: "2027-01-02" };
    expect(validityDays({ fromMonth: 12, fromDay: 21, untilMonth: 12, untilDay: 26 }, after)).toEqual({
      from: "2026-12-21",
      until: "2026-12-26",
    });
  });
  it("takes the year from the flyer's week", () => {
    expect(validityDays({ fromMonth: 12, fromDay: 3, untilMonth: 12, untilDay: 5 }, WEEK)).toEqual({
      from: "2026-12-03",
      until: "2026-12-05",
    });
    expect(validityDays({ fromMonth: 11, fromDay: 22, untilMonth: 12, untilDay: 5 }, WEEK)).toEqual({
      from: "2026-11-22",
      until: "2026-12-05",
    });
  });
  it("handles a flyer over New Year and refuses days far from the week", () => {
    const week = { from: "2026-12-28", until: "2027-01-02" };
    expect(validityDays({ fromMonth: 12, fromDay: 28, untilMonth: 1, untilDay: 2 }, week)).toEqual({
      from: "2026-12-28",
      until: "2027-01-02",
    });
    expect(validityDays({ fromMonth: 3, fromDay: 1, untilMonth: 3, untilDay: 5 }, WEEK)).toBeUndefined();
    expect(validityDays({ fromMonth: 2, fromDay: 30, untilMonth: 3, untilDay: 5 }, WEEK)).toBeUndefined();
    expect(validityDays(undefined, WEEK)).toBeUndefined();
  });
});

describe("parseFlyer", () => {
  it("keeps what passes the unit-price check or the strict layout, with app prices as appPrice", () => {
    const r = parseFlyer([producePage()], WEEK);
    const byTitle = Object.fromEntries(r.products.map((p) => [p.title, p]));
    // checked by the unit price (1.89 / 0.5 kg = 3.78): the Lidl Plus price
    expect(byTitle["Fantasie Datteltomaten"]).toMatchObject({
      appPrice: 1.89,
      sizeText: "500 g",
      unitPriceText: "3,78 EUR/kg",
      kind: "offer",
    });
    expect(byTitle["Fantasie Datteltomaten"].price).toBeUndefined();
    // no unit price, strict layout: origin line and pack line
    expect(byTitle["Beispiel Paprika Mix"]).toMatchObject({
      price: 2.99,
      sizeText: "Je 1 kg",
      from: "2026-11-30",
      until: "2026-12-05",
    });
    expect(byTitle["Beispiel Lauchzwiebeln"]).toMatchObject({ price: 0.45, sizeText: "Je Bund" });
    expect(byTitle["Fantasie Datteltomaten"].sizeText).toBe("500 g");
    expect(r.kept).toBe(3);
  });

  it("drops a price that does not fit the printed unit price and counts it", () => {
    const wrong = sideTile(14, 100, {
      name: ["Fantasie Wein"],
      small: ["Je 0,75 l; 1 l = 4.52"],
      price: "3.29*",
      priceDx: 60,
    });
    const right = sideTile(160, 100, {
      name: ["Fantasie Wein"],
      small: ["Je 0,75 l; 1 l = 4.52"],
      price: "3.39*",
      priceDx: 60,
    });
    const r = parseFlyer([[...wrong, ...right]], WEEK);
    expect(r.products.map((p) => p.price)).toEqual([3.39]);
    expect(r.dropped.inconsistent).toBe(1);
  });

  it("drops tiles that cannot be checked and are not fresh produce (pieces, non-food), under the pack line 'Je Stück'", () => {
    const page = [
      ...sideTile(14, 100, { name: ["Fantasie Wokpfanne"], small: ["Je Stück"], price: "69.99*", priceDx: 60 }),
      ...belowTile(160, 100, { name: ["Fantasie Pullover"], small: ["Je Stück"], price: "19.99*" }),
    ];
    const r = parseFlyer([page], WEEK);
    expect(r.kept).toBe(0);
    expect(r.dropped.unchecked).toBe(2);
  });

  it("keeps a pack of exactly 1 kg beside its price, where no unit price is printed, and not under the text", () => {
    const side = sideTile(14, 100, { name: ["Fantasie Filet"], small: ["Je 1 kg"], price: "8.49*", priceDx: 60 });
    const below = belowTile(160, 100, { name: ["Fantasie Steak"], small: ["Je 1 kg"], price: "9.79*" });
    const r = parseFlyer([[...side, ...below]], WEEK);
    expect(r.products.map((p) => p.title)).toEqual(["Fantasie Filet"]);
  });

  it("uses the validity of the page, and the week where a page has none", () => {
    const tile = sideTile(14, 100, {
      name: ["Fantasie Salat"],
      small: ["Ursprung: Spanien", "Je 2 Stück"],
      price: "0.75*",
      priceDx: 60,
    });
    const r = parseFlyer([[header("Ab Do. 3.12. bis Sa. 5.12."), ...tile], tile.map((i) => ({ ...i, page: 2 }))], WEEK);
    expect(r.products.map((p) => [p.from, p.until])).toEqual([
      ["2026-12-03", "2026-12-05"],
      ["2026-11-30", "2026-12-05"],
    ]);
  });

  it("gives the same product on two pages two different ids", () => {
    const tile = sideTile(14, 100, {
      name: ["Fantasie Salat"],
      small: ["Ursprung: Spanien", "Je 2 Stück"],
      price: "0.75*",
      priceDx: 60,
    });
    const r = parseFlyer([tile, tile.map((i) => ({ ...i, page: 2 }))], WEEK);
    expect(new Set(r.products.map((p) => p.id)).size).toBe(2);
    expect(r.products.every((p) => /^[A-Za-z0-9_.:-]{1,64}$/.test(p.id))).toBe(true);
  });

  it("never gives a row without a plausible price or an earlier price, a UVP or a badge as a row", () => {
    const r = parseFlyer(
      [[...producePage(), t("UVP", 330, 190, 9), t("2.59", 330, 199, 9), t("-30%", 380, 200, 20)]],
      WEEK,
    );
    expect(r.products.every((p) => (p.price ?? p.appPrice ?? 0) > 0)).toBe(true);
    expect(r.products.some((p) => "earlier" in p)).toBe(false);
  });

  it("drops the rows of a page whose dates fit no week near the flyer's instead of giving them the flyer's week", () => {
    const tile = sideTile(14, 100, {
      name: ["Fantasie Salat"],
      small: ["Ursprung: Spanien", "Je 2 Stück"],
      price: "0.75*",
      priceDx: 60,
    });
    const r = parseFlyer([[header("Ab Mo. 1.3. bis Sa. 6.3."), ...tile]], WEEK);
    expect(r.kept).toBe(0);
    expect(r.dropped.validity).toBe(1);
  });

  it("counts a row that kept one of its two prices because the other did not fit its unit price", () => {
    const page = [
      t("Beispiel Knabber", 168, 661),
      t("snacks", 168, 672),
      t("Versch.", 168, 683, 8, SMALL_FONT),
      t("Sorten.", 168, 692, 8, SMALL_FONT),
      t("Je 150 g", 168, 701, 8, SMALL_FONT),
      t("1 kg = 5.00", 168, 710, 8, SMALL_FONT),
      t("Normalpreis:", 168, 719, 8, SMALL_FONT),
      t("0.99", 168, 728, 8, SMALL_FONT),
      t("1 kg = 5.67", 168, 737, 8, SMALL_FONT),
      t("Mit Lidl Plus", 214, 685, 7, "g_d0_f35"),
      t("0.75*", 210, 737, 40, "g_d0_f34"),
    ];
    const r = parseFlyer([page], WEEK);
    expect(r.products).toHaveLength(1);
    expect(r.products[0]).toMatchObject({ appPrice: 0.75 });
    expect(r.products[0].price).toBeUndefined();
    expect(r.dropped.partial).toBe(1);
    expect(summaryNote(r)).toContain("1 kept rows lost one price");
  });

  it("does not take a pack by weight on trust when its unit price is missing, even with an origin line", () => {
    const side = sideTile(14, 100, {
      name: ["Fantasie Filet"],
      small: ["Ursprung: Spanien", "Je 500 g"],
      price: "4.49*",
      priceDx: 60,
    });
    const piece = sideTile(160, 100, {
      name: ["Fantasie Gurke"],
      small: ["Ursprung: Spanien", "Je Stück"],
      price: "0.69*",
      priceDx: 60,
    });
    const r = parseFlyer([[...side, ...piece]], WEEK);
    expect(r.products.map((p) => p.title)).toEqual(["Fantasie Gurke"]);
    expect(r.dropped.unchecked).toBe(1);
  });

  it("says how many rows were kept and dropped", () => {
    const r = parseFlyer([producePage()], WEEK);
    expect(summaryNote(r)).toBe("Lidl: 3 offers kept, 0 rows of the flyer dropped.");
    expect(summaryNote({ ...r, dropped: { ...r.dropped, unchecked: 4, noText: 1 } })).toBe(
      "Lidl: 3 offers kept, 5 rows of the flyer dropped (1 noText, 4 unchecked).",
    );
  });
});
