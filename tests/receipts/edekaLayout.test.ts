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
});
