import { describe, expect, it } from "vitest";
import { ITEM_WITH_CLASS, paidLine, readBill, TOTAL_ANY, type BillOptions } from "../../src/receipts/billLayout";
import type { Receipt } from "../../src/receipts/types";

const OPTIONS: BillOptions = {
  parser: "test@1",
  chainOf: (head) => (/REWE/.test(head) ? "REWE" : undefined),
  total: TOTAL_ANY,
  item: ITEM_WITH_CLASS,
  paid: paidLine("(?:Geg\\.?\\s+)?", "bar|barzahlung|karte|kartenzahlung|gutschein"),
  looseDate: true,
};

/** A tiny invented bon; `after` is everything below the total. */
function bon(after: string[], total = "SUMME 3,00"): string[] {
  return ["REWE Beispielmarkt", "BROT                 3,00 B", total, ...after];
}

function read(lines: string[], o: BillOptions = OPTIONS): Receipt {
  const r = readBill(lines, o);
  if (!r.ok) throw new Error(`not read: ${r.reason}`);
  return r.receipt;
}

describe("shared bon reading", () => {
  it("reads the total with EUR, with a euro sign and with no currency", () => {
    for (const total of ["SUMME EUR 3,00", "SUMME € 3,00", "SUMME 3,00", "Summe  3,00"]) {
      expect(read(bon(["Datum: 05.12.2026"], total)).totalCents).toBe(300);
    }
  });

  it("reads a two digit year next to the label Datum", () => {
    expect(read(bon(["Datum: 05.12.26", "Uhrzeit: 09:15"])).date).toBe("2026-12-05");
  });

  it("takes Barzahlung as cash, a card as card, a voucher as credit", () => {
    const after = ["Barzahlung EUR 1,00", "Kartenzahlung EUR 1,00", "Gutschein EUR 1,00", "Datum: 05.12.2026"];
    expect(read(bon(after)).payment).toEqual(["cash", "card", "credit"]);
  });

  it("keeps the sign of a tax row: the gross amount of a negative row is the one furthest from zero", () => {
    const after = [
      "Datum: 05.12.2026",
      "A = 19,0% -2,52 -0,48 -3,00",
      "B = 7,0% 2,80 0,20 3,00",
      "C 0,0% 1,00 0,00 1,00",
    ];
    expect(read(bon(after)).vatTable).toEqual([
      { vat: "A", grossCents: -300 },
      { vat: "B", grossCents: 300 },
      { vat: "C", grossCents: 100 },
    ]);
  });

  describe("a date without the label Datum", () => {
    it("is the line with a date and a time", () => {
      const r = read(bon(["Beleg 12", "05.12.2026 14:32:10"]));
      expect([r.date, r.time]).toEqual(["2026-12-05", "14:32"]);
    });

    it("is not a coupon or bonus line before the real one", () => {
      const after = [
        "Gutschein gültig bis 31.12.2026 23:59",
        "Punktestand vom 01.12.2026 10:00",
        "Bonus bis 15.01.2027",
        "05.12.2026 14:32",
      ];
      expect(read(bon(after)).date).toBe("2026-12-05");
    });

    it("needs a time on the line, and a month and a day that exist", () => {
      expect(readBill(bon(["Aktion bis 31.12.2026"]), OPTIONS)).toEqual({ ok: false, reason: "layout" });
      expect(readBill(bon(["31.31.2026 14:32"]), OPTIONS)).toEqual({ ok: false, reason: "layout" });
    });

    it("does not apply to a layout that did not ask for it", () => {
      expect(readBill(bon(["05.12.2026 14:32"]), { ...OPTIONS, looseDate: false })).toEqual({
        ok: false,
        reason: "layout",
      });
    });
  });
});
