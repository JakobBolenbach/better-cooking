import { describe, expect, it } from "vitest";
import type { TextItem } from "../../src/chains/types";
import { linesFromItems, linesFromText } from "../../src/receipts/textLines";
import { readRewePenny } from "../../src/receipts/reweLayout";
import { checkValue, difference, linesSum, vatMismatches } from "../../src/receipts/sumCheck";
import type { Receipt } from "../../src/receipts/types";
import { OTHER_BON, PENNY_BON, REWE_BON, REWE_BON_MISSING_LINE } from "./fixtures";

function read(text: string): Receipt {
  const r = readRewePenny(linesFromText(text));
  if (!r.ok) throw new Error(`not read: ${r.reason}`);
  return r.receipt;
}

describe("REWE and Penny layout", () => {
  it("reads chain, date, time and total", () => {
    const r = read(REWE_BON);
    expect([r.chain, r.date, r.time, r.totalCents, r.payment]).toEqual(["REWE", "2026-12-04", "12:34", 935, ["card"]]);
    expect(r.parser).toBe("rewe-penny@1");
  });

  it("reads a quantity line and a weight line onto the item above", () => {
    const [kiwi, , bananas] = read(REWE_BON).lines;
    expect(kiwi).toMatchObject({ name: "KIWI GOLD", qty: 4, unit: "Stk", unitCents: 79, totalCents: 316, vat: "B" });
    expect(bananas).toMatchObject({ name: "BANANEN", qty: 0.792, unit: "kg", unitCents: 249, totalCents: 197 });
  });

  it("attaches a discount under an item to it: the total is the printed amount less the discount, the kind is offer", () => {
    const oat = read(REWE_BON).lines[1];
    expect(oat).toMatchObject({ name: "HAFERDRINK", qty: 2, unitCents: 129, discountCents: -40, totalCents: 218 });
    expect(oat.kind).toBe("offer");
  });

  it("keeps a deposit as a row of its own and never counts it as a discount", () => {
    const lines = read(REWE_BON).lines;
    expect(
      lines.filter((l) => l.depositCents !== undefined).map((l) => [l.name, l.depositCents, l.totalCents]),
    ).toEqual([
      ["PFAND EINWEG", 25, undefined],
      ["LEERGUTBON", -25, undefined],
    ]);
    expect(lines.find((l) => l.name === "BANANEN")?.discountCents).toBeUndefined();
  });

  it("keeps a discount summed per tax class as its own row without an item", () => {
    const row = read(REWE_BON).lines.at(-1)!;
    expect(row).toMatchObject({ name: "Mitarbeiterrabatt 5%", totalCents: -45, item: "" });
    expect(row.kind).toBe("");
  });

  it("adds up to the printed total with the definition of the sum check", () => {
    const r = read(REWE_BON);
    expect(linesSum(r.lines)).toBe(935);
    expect(difference(r)).toBe(0);
    expect(checkValue(r)).toBe("ok");
    expect(vatMismatches(r)).toEqual([]);
  });

  it("shows the difference when a line is missing, and the tax table that disagrees", () => {
    const r = read(REWE_BON_MISSING_LINE);
    expect(checkValue(r)).toBe("-2.49");
    expect(vatMismatches(r)).toEqual(["B"]);
  });

  it("reads a Penny bon: chain, cash payment, date and time on one line", () => {
    const r = read(PENNY_BON);
    expect([r.chain, r.date, r.time, r.totalCents, r.payment]).toEqual(["Penny", "2026-12-05", "08:15", 344, ["cash"]]);
    expect(r.lines.map((l) => l.name)).toEqual(["VOLLMILCH 3,5%", "TOMATEN"]);
    expect(checkValue(r)).toBe("ok");
  });

  it("splits on any run of whitespace: single spaces and tabs give the same bon", () => {
    const squeezed = REWE_BON.replace(/ {2,}/g, " ").replace(/EUR /g, "EUR\t");
    expect(read(squeezed).lines).toEqual(read(REWE_BON).lines);
  });

  it("never takes the card number, the TSE data or the address", () => {
    const text = JSON.stringify(read(REWE_BON));
    for (const secret of [
      "0000000000000000",
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "Musterstadt",
      "Beispielweg",
      "Kasse",
      "VISA",
    ])
      expect(text).not.toContain(secret);
  });

  it("refuses a layout it does not know and a bon without a total", () => {
    expect(readRewePenny(linesFromText(OTHER_BON))).toEqual({ ok: false, reason: "layout" });
    const noTotal = REWE_BON.replace(/SUMME.*\n/, "");
    expect(readRewePenny(linesFromText(noTotal))).toEqual({ ok: false, reason: "total" });
    expect(readRewePenny([])).toEqual({ ok: false, reason: "empty" });
  });

  describe("the shared reading keeps what REWE and Penny bons print (the layouts that share billLayout.ts)", () => {
    it("reads Geg. Barzahlung as cash", () => {
      expect(read(REWE_BON.replace("Geg. VISA        EUR", "Geg. Barzahlung  EUR")).payment).toEqual(["cash"]);
    });

    it("reads a two digit year next to Datum", () => {
      expect(read(REWE_BON.replace("04.12.2026", "04.12.26")).date).toBe("2026-12-04");
    });

    it("takes the time of the date line when Uhrzeit is missing", () => {
      const r = read(REWE_BON.replace("Datum:   04.12.2026", "Datum:   04.12.2026 18:07").replace(/Uhrzeit:.*\n/, ""));
      expect([r.date, r.time]).toEqual(["2026-12-04", "18:07"]);
    });

    it("takes the date only from a line that starts with Datum, not from a line that has the word inside", () => {
      const r = read(REWE_BON.replace("Datum:   04.12.2026", "Ablaufdatum 31.12.2026\nDatum:   04.12.2026"));
      expect(r.date).toBe("2026-12-04");
      expect(readRewePenny(linesFromText(REWE_BON.replace("Datum:   04.12.2026", "Bondatum 04.12.2026")))).toEqual({
        ok: false,
        reason: "layout",
      });
    });

    it("never reads a line with a run of eight or more digits (a card or coupon number) as an item", () => {
      const r = read(REWE_BON.replace("BROT DUNKEL", "KUNDENKARTE 9999999999999   0,10 B\nBROT DUNKEL"));
      expect(r.lines.map((l) => l.name)).not.toContain("KUNDENKARTE 9999999999999");
      expect(JSON.stringify(r)).not.toMatch(/\d{8}/);
    });

    it("reads no quantity line onto a negative row of its own (the staff discount keeps no quantity)", () => {
      const r = read(
        REWE_BON.replace(
          "Mitarbeiterrabatt 5%         -0,45 B",
          "Mitarbeiterrabatt 5%         -0,45 B\n  3 Stk x                     0,15",
        ),
      );
      expect(r.lines.at(-1)).toMatchObject({ name: "Mitarbeiterrabatt 5%", totalCents: -45 });
      expect(r.lines.at(-1)?.qty).toBeUndefined();
    });

    it("reads the gross amount of a tax row whatever the column order, with its sign", () => {
      const r = read(
        REWE_BON.replace("B =  7,0%       8,74     0,61     9,35", "B =  7,0%       9,35     8,74     0,61"),
      );
      expect(r.vatTable[0]).toEqual({ vat: "B", grossCents: 935 });
    });

    it("keeps a staff or percent discount as a row of its own, not an item's discount", () => {
      const bread = read(REWE_BON).lines.at(-2);
      expect(bread).toMatchObject({ name: "BROT DUNKEL", totalCents: 249 });
      expect(read(REWE_BON).lines.at(-1)).toMatchObject({ name: "Mitarbeiterrabatt 5%", totalCents: -45 });
    });
  });

  it("stores single spaces in a name whose words are separate text items", () => {
    const cell = (str: string, x: number, width: number): TextItem => ({
      str,
      x,
      y: 10,
      width,
      height: 8,
      fontName: "m",
      page: 1,
    });
    const bon = (y: number, ...cells: [string, number, number][]) =>
      cells.map(([s, x, w]) => ({ ...cell(s, x, w), y }));
    const items = [
      ...bon(0, ["REWE", 10, 30]),
      ...bon(10, ["KIWI", 10, 24], ["GOLD", 50, 24], ["3,16", 200, 24], ["B", 240, 6]),
      ...bon(20, ["SUMME", 10, 30], ["EUR", 60, 18], ["3,16", 200, 24]),
      ...bon(30, ["Datum", 10, 30], ["04.12.2026", 60, 60]),
    ];
    const r = readRewePenny(linesFromItems([items]));
    expect(r.ok && r.receipt.lines[0].name).toBe("KIWI GOLD");
  });
});
