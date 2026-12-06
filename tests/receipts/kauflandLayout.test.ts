import { describe, expect, it } from "vitest";
import { readKaufland } from "../../src/receipts/kauflandLayout";
import { readReceiptText } from "../../src/receipts/readReceipt";
import { linesFromText } from "../../src/receipts/textLines";
import { checkValue, difference, vatMismatches } from "../../src/receipts/sumCheck";
import type { Receipt } from "../../src/receipts/types";
import { KAUFLAND_BON, KAUFLAND_BON_MISSING_LINE, KAUFLAND_BON_PLAIN, PENNY_BON, REWE_BON } from "./fixtures";

function read(text: string): Receipt {
  const r = readKaufland(linesFromText(text));
  if (!r.ok) throw new Error(`not read: ${r.reason}`);
  return r.receipt;
}

describe("Kaufland layout", () => {
  it("reads chain, date with a two-digit year, time, total and payment", () => {
    const r = read(KAUFLAND_BON);
    expect([r.chain, r.date, r.time, r.totalCents, r.payment]).toEqual([
      "Kaufland",
      "2026-12-04",
      "12:34",
      634,
      ["card"],
    ]);
    expect(r.parser).toBe("kaufland@1");
  });

  it("reads the total with and without EUR, the labelled date, the time and cash, and never the change", () => {
    const r = read(KAUFLAND_BON_PLAIN);
    expect([r.date, r.time, r.totalCents, r.payment]).toEqual(["2026-12-05", "08:15", 358, ["cash"]]);
    expect(r.lines.map((l) => [l.name, l.totalCents, l.vat])).toEqual([
      ["Milch 1,5%", 109, undefined],
      ["Brot", 249, undefined],
    ]);
  });

  it("attaches Mengenrabatt below an item to it: the total is the printed amount less the discount, the kind is offer", () => {
    const oat = read(KAUFLAND_BON).lines[0];
    expect(oat).toMatchObject({ name: "Haferdrink", qty: 2, unit: "Stk", unitCents: 129, discountCents: -40 });
    expect(oat.totalCents).toBe(258 - 40);
    expect(oat.kind).toBe("offer");
  });

  it("reads a weight line onto the item above, and keeps a deposit and a returned deposit as rows of their own", () => {
    const lines = read(KAUFLAND_BON).lines;
    expect(lines[1]).toMatchObject({
      name: "Bananen",
      qty: 0.792,
      unit: "kg",
      unitCents: 249,
      totalCents: 197,
      vat: "B",
    });
    expect(lines.filter((l) => l.depositCents !== undefined).map((l) => [l.name, l.depositCents])).toEqual([
      ["Pfand", 25],
      ["Leergutbon", -25],
    ]);
  });

  it("adds up to the printed total and the tax table with the definition of the sum check", () => {
    const r = read(KAUFLAND_BON);
    expect(difference(r)).toBe(0);
    expect(checkValue(r)).toBe("ok");
    expect(vatMismatches(r)).toEqual([]);
  });

  it("shows the difference when a line is missing", () => {
    const r = read(KAUFLAND_BON_MISSING_LINE);
    expect(checkValue(r)).toBe("-2.19");
    expect(vatMismatches(r)).toEqual(["B"]);
  });

  it("never takes the card number, the TSE data or the address", () => {
    const text = JSON.stringify(read(KAUFLAND_BON));
    for (const secret of [
      "0000000000000",
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "Beispielstadt",
      "Musterweg",
      "Kasse",
      "Kartenzahlung",
    ])
      expect(text).not.toContain(secret);
  });

  it("refuses the bon of another chain, a bon without a total and no lines", () => {
    expect(readKaufland(linesFromText(REWE_BON))).toEqual({ ok: false, reason: "layout" });
    expect(readKaufland(linesFromText(KAUFLAND_BON.replace(/Summe.*\n/, "")))).toEqual({ ok: false, reason: "total" });
    expect(readKaufland([])).toEqual({ ok: false, reason: "empty" });
  });

  it("is found by the import next to REWE and Penny, and does not take their bons", () => {
    const k = readReceiptText(KAUFLAND_BON);
    expect(k.ok && k.receipt.chain).toBe("Kaufland");
    const p = readReceiptText(PENNY_BON);
    expect(p.ok && p.receipt.chain).toBe("Penny");
  });
});
