import { describe, expect, it } from "vitest";
import type { TextItem } from "../../src/chains/types";
import { chainInHead, COMMON_CHAINS, isCommonChain } from "../../src/receipts/chainNames";
import { GENERIC_PARSER, readGeneric } from "../../src/receipts/genericLayout";
import { readRewePenny } from "../../src/receipts/reweLayout";
import { readReceiptText } from "../../src/receipts/readReceipt";
import { difference, vatMismatches } from "../../src/receipts/sumCheck";
import { linesFromItems, linesFromText } from "../../src/receipts/textLines";
import {
  ALDI_LIKE_BON,
  DM_LIKE_BON,
  KAUFLAND_BON,
  LIDL_LIKE_BON,
  PENNY_BON,
  REWE_BON,
  UNKNOWN_STORE_BON,
} from "./fixtures";

const ok = (text: string) => {
  const r = readReceiptText(text);
  if (!r.ok) throw new Error(`not read: ${r.reason}`);
  return r.receipt;
};

describe("the general reader", () => {
  it("reads an Aldi-like bon: items, quantity, deposit, change; no head, tax table or TSE line is an item", () => {
    const r = ok(ALDI_LIKE_BON);
    expect(r.parser).toBe(GENERIC_PARSER);
    expect(r.chain).toBe("Aldi Süd");
    expect(r.lines.map((l) => l.name)).toEqual([
      "Joghurt Natur",
      "Bio Haferflocken",
      "Mineralwasser",
      "Pfand",
      "Butter 250 g",
    ]);
    expect(r.lines[2]).toMatchObject({ qty: 6, unit: "Stk", unitCents: 35, totalCents: 35 });
    expect(r.lines[3]).toMatchObject({ depositCents: 150 });
    expect([r.date, r.time, r.totalCents, r.payment]).toEqual(["2026-12-04", "17:45", 582, ["cash"]]);
    expect(difference(r)).toBe(0);
    expect(JSON.stringify(r)).not.toMatch(/1234|TSE|DE123456789|Tel/);
  });

  it("reads a dm-like bon: discount below an item, no zero-amount card line, Zwischensumme is no item", () => {
    const r = ok(DM_LIKE_BON);
    expect(r.parser).toBe(GENERIC_PARSER);
    expect(r.chain).toBe("dm");
    expect(r.lines.map((l) => l.name)).toEqual(["Handcreme", "Zahnpasta Minze", "Duschgel Test"]);
    expect(r.lines.map((l) => l.vat)).toEqual(["1", "1", "1"]);
    expect(vatMismatches(r)).toEqual([]);
    expect(r.lines[1]).toMatchObject({ discountCents: -30, totalCents: 115, kind: "offer" });
    expect([r.date, r.time, r.totalCents, r.payment]).toEqual(["2026-12-05", "09:12", 605, ["card"]]);
    expect(difference(r)).toBe(0);
  });

  it("reads a Lidl-like text with a quantity in the item line and Zu zahlen as the total", () => {
    const r = ok(LIDL_LIKE_BON);
    expect(r.chain).toBe("Lidl");
    expect(r.lines[0]).toMatchObject({ name: "Apfelsaft", qty: 2, unitCents: 149, totalCents: 298 });
    expect([r.date, r.time, r.totalCents]).toEqual(["2026-12-06", "18:03", 706]);
    expect(difference(r)).toBe(0);
  });

  it("reads the same bon from PDF text items (linesFromItems)", () => {
    const rows = ALDI_LIKE_BON.split("\n").filter(Boolean);
    const items: TextItem[] = rows.flatMap((row, i) => {
      const m = /^(.*\S)\s{2,}(\S.*)$/.exec(row);
      const at = { y: 10 + i * 14, height: 10, fontName: "f", page: 1 };
      return m
        ? [
            { str: m[1], x: 10, width: 120, ...at },
            { str: m[2], x: 200, width: 40, ...at },
          ]
        : [{ str: row, x: 10, width: 150, ...at }];
    });
    const r = readGeneric(linesFromItems([items]));
    expect(r.ok && r.receipt.totalCents).toBe(582);
    expect(r.ok && r.receipt.lines.length).toBe(5);
  });

  it("leaves the chain empty when no common chain is named, for the review to ask", () => {
    const r = ok(UNKNOWN_STORE_BON);
    expect(r.chain).toBe("");
    expect(r.lines).toHaveLength(2);
    expect(difference(r)).toBe(0);
  });

  it("keeps a receipt that does not add up, so the review shows the difference", () => {
    const r = ok(LIDL_LIKE_BON.replace("Brot Dinkel                   2,19 B\n", ""));
    expect(difference(r)).toBe(-219);
  });

  it("says why when there is no total or no item", () => {
    expect(readGeneric(linesFromText("Lidl\nApfelsaft 1,49 B\n04.12.2026"))).toEqual({ ok: false, reason: "total" });
    expect(readGeneric(linesFromText("Lidl\nMusterstr. 1\nSumme 1,00"))).toEqual({ ok: false, reason: "lines" });
    expect(readGeneric([])).toEqual({ ok: false, reason: "empty" });
  });

  it("does not take a head or payment line with an amount as an item", () => {
    const r = ok(`Lidl\nTel. 030 12,34\nUSt-IdNr DE123456789 5,00\nKasse 3 1,00\nApfel 1,00 B\nSumme 1,00\nBar 1,00\n`);
    expect(r.lines.map((l) => l.name)).toEqual(["Apfel"]);
  });
});

describe("the chain-specific readers stay first", () => {
  it("REWE, Penny and Kaufland are not read by the general reader", () => {
    expect(ok(REWE_BON).parser).toBe("rewe-penny@1");
    expect(ok(PENNY_BON).parser).toBe("rewe-penny@1");
    expect(ok(KAUFLAND_BON).parser).toBe("kaufland@2");
  });
});

describe("the chain names", () => {
  it("finds a common chain in the head and none otherwise; bare Aldi is none", () => {
    expect(chainInHead("EDEKA Marktkauf Musterstadt")).toBe("EDEKA");
    expect(chainInHead("Penny Markt\nEDEKA")).toBe("Penny");
    expect(chainInHead("ALDI Musterstr 1")).toBeUndefined();
    expect(chainInHead("Frischemarkt")).toBeUndefined();
    expect(COMMON_CHAINS).toHaveLength(21);
    expect(isCommonChain(" dm ")).toBe(true);
    expect(isCommonChain("Frischemarkt")).toBe(false);
  });
});

const bon = (head: string, items: string, rest = "Summe 5,00\nBar 5,00\n04.12.2026 10:00\n") =>
  `${head}\n${items}\n${rest}`;

describe("the chain is only guessed from the head", () => {
  it("does not take a brand from an item, a tax line or an item name", () => {
    const tegut = ok(bon("tegut... Musterweg 1", "Müller Milchreis 0,89 B\nBrot 4,11 B"));
    expect(tegut.chain).toBe("Tegut");
    const alnatura = ok(bon("Frischemarkt", "Alnatura Dinkelflakes 2,99 B\nBrot 2,01 B"));
    expect(alnatura.chain).toBe("");
    const bakery = ok(
      bon(
        "Bäckerei Beispiel",
        "Brot 3,00 B\nBrötchen 2,00 B",
        "Summe 5,00\nBar 5,00\nB 7% Netto 4,67 0,33 5,00\n04.12.2026 10:00\n",
      ),
    );
    expect(bakery.chain).toBe("");
    const hit = ok(bon("Kiosk Beispiel", "Bahlsen Hit 1,00 B\nBrot 4,00 B"));
    expect(hit.chain).toBe("");
  });

  it("takes a store name only in the form a store prints it", () => {
    expect(chainInHead("Müller Drogerie\nMusterstr")).toBe("Müller");
    expect(chainInHead("Frau Müller\nMusterstr")).toBeUndefined();
    expect(chainInHead("HIT Markt")).toBe("Hit");
    expect(chainInHead("Netto Marken-Discount")).toBe("Netto");
    expect(chainInHead("Netto\nMusterstr")).toBe("Netto");
    expect(chainInHead("Alnatura Super Natur Markt")).toBe("Alnatura");
  });
});

describe("lines before the total", () => {
  it("keeps a coupon, a customer discount and a bon discount as rows, whatever their name", () => {
    const r = ok(
      bon(
        "Lidl",
        "Brot 3,00 B\nPayback Coupon -1,00\nKundenrabatt -0,50\nBon-Rabatt -0,20\nKäse 3,70 B",
        "Summe 5,00\nBar 5,00\n04.12.2026 10:00\n",
      ),
    );
    expect(r.lines.map((l) => l.name)).toEqual(["Brot", "Payback Coupon", "Kundenrabatt", "Bon-Rabatt", "Käse"]);
    expect(difference(r)).toBe(0);
  });

  it("skips a card line, a masked or grouped number even with a class letter", () => {
    const r = ok(
      bon(
        "Lidl",
        "Brot 5,00 B\nLidl Plus Karte 1,00 A\nKarte 1234 5678 0,50 A\nKundenkarte ************1234 2,00 A\nDeutschlandcard 3,00 A\nPoint ***1234 4,00 B",
      ),
    );
    expect(r.lines.map((l) => l.name)).toEqual(["Brot"]);
    expect(JSON.stringify(r)).not.toMatch(/1234|5678/);
  });
});

describe("two total lines", () => {
  it("uses the amount that was paid and keeps the coupon between them as a row", () => {
    const r = ok(
      bon(
        "Lidl",
        "Brot 4,00 B\nKäse 6,00 B",
        "Summe 10,00\nCoupon -1,00\nZu zahlen 9,00\nBar 9,00\n04.12.2026 10:00\n",
      ),
    );
    expect(r.totalCents).toBe(900);
    expect(r.lines.map((l) => l.name)).toEqual(["Brot", "Käse", "Coupon"]);
    expect(difference(r)).toBe(0);
  });
});

describe("the date", () => {
  it("is empty when there is none, for the review to ask", () => {
    const r = ok("Lidl\nBrot 5,00 B\nSumme 5,00\nBar 5,00\n");
    expect(r.date).toBe("");
  });

  it("is the purchase, not a print or export date", () => {
    const r = ok(
      bon(
        "Lidl",
        "Brot 5,00 B",
        "Summe 5,00\nBar 5,00\nDruckdatum 10.12.2026 09:00\nExportiert am 10.12.2026 09:01\nDatum 04.12.2026 17:45\n",
      ),
    );
    expect([r.date, r.time]).toEqual(["2026-12-04", "17:45"]);
  });
});

describe("a chain reader that recognised its chain and failed", () => {
  it("falls back to the general reader and says which chain it was", () => {
    const text = REWE_BON.replace("Datum:   04.12.2026\nUhrzeit: 12:34:56 Uhr", "Bondatum: 04.12.2026 12:34");
    expect(readRewePenny(linesFromText(text))).toEqual({ ok: false, reason: "layout" });
    const r = ok(text);
    expect([r.parser, r.chain, r.fallbackFrom, r.date]).toEqual([GENERIC_PARSER, "REWE", "REWE", "2026-12-04"]);
    expect(difference(r)).toBe(0);
  });

  it("is not set for a bon the chain reader reads, or one of no chain", () => {
    expect(ok(REWE_BON).fallbackFrom).toBeUndefined();
    expect(ok(ALDI_LIKE_BON).fallbackFrom).toBeUndefined();
  });
});
