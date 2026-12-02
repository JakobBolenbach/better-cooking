import { describe, expect, it } from "vitest";
import { packQuantity, parseFlyer, summaryNote, validityDays } from "../../src/chains/lidlRows";
import { belowTile, header, producePage, sideTile, t } from "./lidlFixtures";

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
    expect(byTitle["Fantasie Dattel tomaten"]).toMatchObject({
      appPrice: 1.89,
      sizeText: "500 g",
      unitPriceText: "3,78 EUR/kg",
      kind: "offer",
    });
    expect(byTitle["Fantasie Dattel tomaten"].price).toBeUndefined();
    // no unit price, strict layout: origin line and pack line
    expect(byTitle["Beispiel Paprika Mix"]).toMatchObject({
      price: 2.99,
      sizeText: "Je 1 kg",
      from: "2026-11-30",
      until: "2026-12-05",
    });
    expect(byTitle["Beispiel Lauch zwiebeln"]).toMatchObject({ price: 0.45, sizeText: "Je Bund" });
    expect(byTitle["Fantasie Dattel tomaten"].sizeText).toBe("500 g");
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

  it("says how many rows were kept and dropped", () => {
    const r = parseFlyer([producePage()], WEEK);
    expect(summaryNote(r)).toBe("Lidl: 3 offers kept, 0 rows of the flyer dropped.");
    expect(summaryNote({ ...r, dropped: { ...r.dropped, unchecked: 4, noText: 1 } })).toBe(
      "Lidl: 3 offers kept, 5 rows of the flyer dropped (1 noText, 4 unchecked).",
    );
  });
});
