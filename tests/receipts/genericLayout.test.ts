import { describe, expect, it } from "vitest";
import type { TextItem } from "../../src/chains/types";
import { chainInHead, COMMON_CHAINS, isCommonChain } from "../../src/receipts/chainNames";
import { GENERIC_PARSER, readGeneric } from "../../src/receipts/genericLayout";
import { readReceiptText } from "../../src/receipts/readReceipt";
import { difference } from "../../src/receipts/sumCheck";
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
    expect(chainInHead("EDEKA Marktkauf Musterstadt")).toBe("Marktkauf");
    expect(chainInHead("ALDI Musterstr 1")).toBeUndefined();
    expect(chainInHead("Frischemarkt")).toBeUndefined();
    expect(COMMON_CHAINS).toHaveLength(21);
    expect(isCommonChain(" dm ")).toBe(true);
    expect(isCommonChain("Frischemarkt")).toBe(false);
  });
});
