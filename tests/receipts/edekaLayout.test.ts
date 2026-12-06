import { describe, expect, it } from "vitest";
import { readEdeka } from "../../src/receipts/edekaLayout";
import { readReceiptText } from "../../src/receipts/readReceipt";
import { checkValue, difference, linesSum, vatMismatches } from "../../src/receipts/sumCheck";
import { linesFromText } from "../../src/receipts/textLines";
import type { Receipt } from "../../src/receipts/types";
import { EDEKA_BON, EDEKA_BON_MISSING_LINE, EDEKA_BON_SHORT, OTHER_BON, PENNY_BON, REWE_BON } from "./fixtures";

function read(text: string): Receipt {
  const r = readEdeka(linesFromText(text));
  if (!r.ok) throw new Error(`not read: ${r.reason}`);
  return r.receipt;
}

describe("EDEKA layout", () => {
  it("reads chain, date, time, total and payment", () => {
    const r = read(EDEKA_BON);
    expect([r.chain, r.date, r.time, r.totalCents, r.payment]).toEqual([
      "EDEKA",
      "2026-12-05",
      "14:32",
      1088,
      ["card"],
    ]);
    expect(r.parser).toBe("edeka@1");
  });

  it("reads quantity, weight, discount and deposit as the REWE layout does", () => {
    const lines = read(EDEKA_BON).lines;
    expect(lines[0]).toMatchObject({
      name: "BIO MILCH 1L",
      qty: 2,
      unit: "Stk",
      unitCents: 129,
      discountCents: -40,
      totalCents: 218,
      kind: "offer",
    });
    expect(lines[1]).toMatchObject({ name: "BANANEN", qty: 0.792, unit: "kg", unitCents: 249, totalCents: 197 });
    expect(lines[2]).toMatchObject({ name: "PFAND EINWEG", depositCents: 25, vat: "A" });
  });

  it("adds up to the printed total and to a tax table that starts with the gross amount", () => {
    const r = read(EDEKA_BON);
    expect(linesSum(r.lines)).toBe(1088);
    expect(difference(r)).toBe(0);
    expect(vatMismatches(r)).toEqual([]);
    expect(r.vatTable).toEqual([
      { vat: "B", grossCents: 664 },
      { vat: "A", grossCents: 424 },
    ]);
  });

  it("shows the difference when a line is missing", () => {
    const r = read(EDEKA_BON_MISSING_LINE);
    expect(checkValue(r)).toBe("-2.49");
    expect(vatMismatches(r)).toEqual(["B"]);
  });

  it("reads the short form: E center, a two digit year without labels, the total with a euro sign, cash", () => {
    const r = read(EDEKA_BON_SHORT);
    expect([r.chain, r.date, r.time, r.totalCents, r.payment]).toEqual(["EDEKA", "2026-12-05", "09:05", 728, ["cash"]]);
    expect(checkValue(r)).toBe("ok");
    expect(r.vatTable).toEqual([]);
  });

  it("never takes the Deutschland Card number, the card number, the TSE data or the address", () => {
    const text = JSON.stringify(read(EDEKA_BON));
    for (const secret of [
      "9999999999999",
      "0000",
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "Musterstadt",
      "Teststrasse",
      "Deutschland Card",
    ])
      expect(text).not.toContain(secret);
  });

  it("does not read the bon of another chain, and the other layouts do not read this one", () => {
    for (const other of [REWE_BON, PENNY_BON, OTHER_BON])
      expect(readEdeka(linesFromText(other))).toEqual({ ok: false, reason: "layout" });
    expect(readEdeka(linesFromText(EDEKA_BON.replace(/SUMME.*\n/, "")))).toEqual({ ok: false, reason: "total" });
    expect(readEdeka([])).toEqual({ ok: false, reason: "empty" });
  });

  it("is found by the shared reader, which tries it after REWE and Penny", () => {
    const r = readReceiptText(EDEKA_BON);
    expect(r.ok && r.receipt.chain).toBe("EDEKA");
    const rewe = readReceiptText(REWE_BON);
    expect(rewe.ok && rewe.receipt.parser).toBe("rewe-penny@1");
  });

  describe("the payment lines", () => {
    const withAfter = (...after: string[]): Receipt =>
      read(EDEKA_BON.replace(/Kartenzahlung.*\n/, "").replace("Datum:", `${after.join("\n")}\nDatum:`));

    it("reads EC-Cash and Kreditkarte as a card, with and without Geg.", () => {
      expect(withAfter("Geg. EC-Cash EUR 10,88").payment).toEqual(["card"]);
      expect(withAfter("Kreditkarte EUR 10,88").payment).toEqual(["card"]);
    });

    it("takes a balance line or a coupon line after SUMME for no payment", () => {
      expect(withAfter("Kartenzahlung EUR 10,88", "Ihr Bonus-Guthaben EUR 1,50").payment).toEqual(["card"]);
      expect(withAfter("Kartenzahlung EUR 10,88", "Gutschein für Ihren nächsten Einkauf 2,00").payment).toEqual([
        "card",
      ]);
    });

    it("takes a change line for no payment, even when it names cash", () => {
      expect(withAfter("Bar EUR 20,00", "Rückgeld BAR EUR 9,12").payment).toEqual(["cash"]);
    });
  });

  describe("a negative line below an item", () => {
    /** Two items (SHAMPOO in class A, BROT in class B), the given negative lines below BROT, and the tax table that goes with them. */
    const bon = (negative: string, total: string, a: string, b: string) => `EDEKA Beispielmarkt
EUR
SHAMPOO MILD                  3,99 A
BROT DUNKEL                   2,49 B
${negative}
SUMME            EUR         ${total}
Kartenzahlung    EUR         ${total}
Steuer %    Brutto    Netto    Steuer
B =  7,0%     ${b}     0,00      0,00
A = 19,0%     ${a}     0,00      0,00
05.12.26  09:05
`;

    it("is a row of its own, with its tax class, when it is a coupon of the bon in another class", () => {
      const r = read(bon("Coupon Frühling                -1,00 A", "5,48", "2,99", "2,49"));
      expect(r.lines.map((l) => [l.name, l.totalCents, l.vat])).toEqual([
        ["SHAMPOO MILD", 399, "A"],
        ["BROT DUNKEL", 249, "B"],
        ["Coupon Frühling", -100, "A"],
      ]);
      expect(r.lines[1].discountCents).toBeUndefined();
      expect(difference(r)).toBe(0);
      expect(vatMismatches(r)).toEqual([]);
    });

    it("is a row of its own when it is named like an item discount but has another tax class", () => {
      const r = read(bon("Rabatt 10%                    -0,25 A", "6,23", "3,74", "2,49"));
      expect(r.lines[1].discountCents).toBeUndefined();
      expect(r.lines[2]).toMatchObject({ name: "Rabatt 10%", totalCents: -25, vat: "A", kind: "" });
      expect(vatMismatches(r)).toEqual([]);
    });

    it("is a row of its own when it is a staff discount or a bon coupon, even in the class of the item", () => {
      const r = read(bon("Mitarbeiterrabatt            -0,10 B", "6,38", "3,99", "2,39"));
      expect(r.lines[1].discountCents).toBeUndefined();
      expect(r.lines[2]).toMatchObject({ name: "Mitarbeiterrabatt", totalCents: -10, vat: "B" });
      expect(vatMismatches(r)).toEqual([]);
    });

    it.each([
      ["Aktionsrabatt                -0,10 B"],
      ["Mengenrabatt                 -0,10 B"],
      ["Preisvorteil                 -0,10 B"],
      ["Rabatt 10%                   -0,10 B"],
    ])("belongs to the item when it is named like an item discount and has the item's tax class (%s)", (negative) => {
      const r = read(bon(negative, "6,38", "3,99", "2,39"));
      expect(r.lines[1]).toMatchObject({ discountCents: -10, totalCents: 239, kind: "offer" });
      expect(r.lines).toHaveLength(2);
      expect(vatMismatches(r)).toEqual([]);
    });

    it.each([
      ["DeutschlandCard             -0,10 B"],
      ["Gutschein                   -0,10 B"],
      ["Wertbon                     -0,10 B"],
      ["Sofortrabatt                -0,10 B"],
      ["Treuerabatt                 -0,10 B"],
    ])("is a row of its own when it is a bon level discount in the class of the item (%s)", (negative) => {
      const r = read(bon(negative, "6,38", "3,99", "2,39"));
      expect(r.lines[1].discountCents).toBeUndefined();
      expect(r.lines[1].kind).not.toBe("offer");
      expect(r.lines).toHaveLength(3);
      expect(r.lines[2]).toMatchObject({ totalCents: -10, vat: "B" });
      expect(vatMismatches(r)).toEqual([]);
    });

    it("is judged by its name alone when the negative line has no tax class letter (`*`)", () => {
      const own = read(bon("DeutschlandCard             -0,10 *", "6,38", "3,99", "2,39"));
      expect(own.lines[1].discountCents).toBeUndefined();
      const item = read(bon("Aktionsrabatt                -0,10 *", "6,38", "3,99", "2,39"));
      expect(item.lines[1]).toMatchObject({ discountCents: -10, totalCents: 239 });
    });
  });

  describe("the date", () => {
    const withAfter = (...after: string[]): Receipt =>
      read(EDEKA_BON_SHORT.replace("05.12.26  09:05\n", `${after.join("\n")}\n05.12.26  09:05\n`));

    it.each([
      "Coupon Ablaufdatum 31.12.26 23:59",
      "Gültigkeitsdatum 31.12.26 23:59",
      "Einlösedatum 31.12.26 23:59",
      "Datum der Einlösung 31.12.26",
    ])("is not the date of a coupon line after SUMME (%s)", (coupon) => {
      expect(withAfter(coupon)).toMatchObject({ date: "2026-12-05", time: "09:05" });
    });
  });
});
