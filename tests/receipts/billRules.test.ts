import { describe, expect, it } from "vitest";
import { billDate, isItemDiscount, itemDiscountNames } from "../../src/receipts/billRules";

describe("isItemDiscount", () => {
  it.each(["Mengenrabatt", "Rabatt", "30% Rabatt", "30 % Rabatt", "Rabatt 30%", "10% Mengenrabatt", "rabatt"])(
    "%s is the discount of the item above",
    (name) => expect(isItemDiscount(name)).toBe(true),
  );

  it.each([
    "5% Mitarbeiterrabatt",
    "Mitarbeiterrabatt 5%",
    "10 % Bonrabatt",
    "Bonrabatt",
    "Rabatt Kaufland Card",
    "Rabattcoupon",
    "Rabatt-Coupon",
    "Coupon",
    "5%",
    "Pfand",
    "",
  ])("%s is not", (name) => expect(isItemDiscount(name)).toBe(false));
});

describe("itemDiscountNames", () => {
  const test = itemDiscountNames(["aktionsrabatt", "preisvorteil"]);

  it.each(["Rabatt", "30% Rabatt", "Aktionsrabatt", "20 % Aktionsrabatt", "Preisvorteil", "Preisvorteil 20%"])(
    "%s counts with the extra words",
    (name) => expect(test(name)).toBe(true),
  );

  it.each(["Sofortrabatt", "Bonrabatt", "Preisvorteil Coupon", "Aktion"])("%s does not", (name) =>
    expect(test(name)).toBe(false),
  );

  it("keeps the base rule for every list, so a fix there reaches all chains", () => {
    for (const name of ["Mengenrabatt", "rabatt 30%"]) expect(test(name)).toBe(isItemDiscount(name));
  });
});

describe("billDate", () => {
  it("takes the line named Datum first, then a line with date and time, and no line with a date alone", () => {
    expect(billDate(["x 01.01.26", "Datum: 04.12.2026", "05.12.26 10:00"])).toEqual({ date: "2026-12-04" });
    expect(billDate(["x 01.01.26", "05.12.26 10:00 Bon"])).toEqual({ date: "2026-12-05", time: "10:00" });
    expect(billDate(["x 01.01.26"])).toEqual({});
  });

  it("reads only the line named Datum when the layout is not loose", () => {
    expect(billDate(["05.12.26 10:00 Bon"], false)).toEqual({});
    expect(billDate(["Datum: 05.12.2026", "Uhrzeit: 10:00"], false)).toEqual({ date: "2026-12-05", time: "10:00" });
  });

  it.each([
    "Ablaufdatum 31.12.26",
    "Gültigkeitsdatum 31.12.26 23:59",
    "Einlösedatum 31.12.26",
    "Coupon Datum 31.12.26",
  ])("a coupon line %s never wins over the line of the bon", (coupon) => {
    expect(billDate(["04.12.26 12:34 Bon-Nr 0000", coupon])).toEqual({ date: "2026-12-04", time: "12:34" });
    expect(billDate([coupon, "04.12.26 12:34 Bon-Nr 0000"])).toEqual({ date: "2026-12-04", time: "12:34" });
    expect(billDate([coupon])).toEqual({});
  });

  it("reads the time from the Uhrzeit line and ignores an impossible date", () => {
    expect(billDate(["Nr 45.13.26", "Datum: 04.12.2026", "Uhrzeit: 08:15"])).toEqual({
      date: "2026-12-04",
      time: "08:15",
    });
  });
});
