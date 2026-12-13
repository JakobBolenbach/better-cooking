// The price of one item over time (ADR 0014 "History view", part 10): grouping by item, unit prices per base unit, offers, deposit and discount rows,
// a receipt in two places once, sorting, search. All receipts are invented.
import { describe, expect, it } from "vitest";
import { readHistory } from "../src/receiptHistory";
import type { HistoryReceipt } from "../src/receiptHistory";
import type { ReceiptEntry } from "../src/receiptIndex";
import { itemsOf, itemsOfYear, searchItems, unitPriceOf } from "../src/receiptItems";
import type { ReceiptLine } from "../src/receipts/types";

const L = (name: string, totalCents: number | undefined, o: Partial<ReceiptLine> = {}): ReceiptLine => ({
  name,
  totalCents,
  pack: "",
  item: "",
  kind: "",
  ...o,
});
const R = (date: string, lines: ReceiptLine[], chain = "REWE", o: Partial<HistoryReceipt> = {}): HistoryReceipt => ({
  path: `K/${date.slice(0, 4)}/${date} ${chain}.md`,
  chain,
  date,
  totalCents: 0,
  depositCents: 0,
  lines,
  ...o,
});
const find = (items: ReturnType<typeof itemsOf>, name: string) => items.find((i) => i.name === name);

describe("unitPriceOf", () => {
  it("takes the printed price per kg of a weighed line", () => {
    expect(unitPriceOf(L("BANANEN", 198, { qty: 0.792, unit: "kg", unitCents: 249 }))).toEqual({
      cents: 249,
      per: "kg",
    });
  });
  it("takes the discount into account: the line total is net, the printed unit price is not", () => {
    // 0.8 kg at 2,49 less 0,50: 1,49 paid, 1,86 per kg.
    expect(unitPriceOf(L("BANANEN", 149, { qty: 0.8, unit: "kg", unitCents: 249, discountCents: -50 }))).toEqual({
      cents: 186,
      per: "kg",
    });
    // 4 at 0,79 less 0,40: 2,76 paid, 0,69 per piece.
    expect(unitPriceOf(L("KIWI", 276, { qty: 4, unit: "Stk", unitCents: 79, discountCents: -40 }))).toEqual({
      cents: 69,
      per: "piece",
    });
  });
  it("keeps a pack like 6 x 1,5 l as the price of the whole pack, per piece", () => {
    expect(unitPriceOf(L("WASSER", 420, { pack: "6 x 1,5 l" }))).toEqual({ cents: 420, per: "piece" });
  });
  it("computes per kg from the weight when no unit price is printed, and from grams", () => {
    expect(unitPriceOf(L("KÄSE", 300, { qty: 250, unit: "g" }))).toEqual({ cents: 1200, per: "kg" });
  });
  it("computes per litre from the pack size and the number of packs", () => {
    expect(unitPriceOf(L("HAFERDRINK", 218, { qty: 2, unit: "Stk", pack: "1 l" }))).toEqual({ cents: 109, per: "l" });
    expect(unitPriceOf(L("MILCH", 99, { pack: "500 ml" }))).toEqual({ cents: 198, per: "l" });
  });
  it("gives a price per piece for a counted line and for a pack of pieces", () => {
    expect(unitPriceOf(L("KIWI", 316, { qty: 4, unit: "Stk", unitCents: 79 }))).toEqual({ cents: 79, per: "piece" });
    expect(unitPriceOf(L("EIER", 240, { pack: "6" }))).toEqual({ cents: 40, per: "piece" });
    expect(unitPriceOf(L("BROT", 249))).toEqual({ cents: 249, per: "piece" });
  });
  it("gives none for no price, an unknown unit or a loose pack", () => {
    expect(unitPriceOf(L("GRATIS", 0))).toBeUndefined();
    expect(unitPriceOf(L("PFAND", undefined))).toBeUndefined();
    expect(unitPriceOf(L("X", 100, { qty: 2, unit: "Bund" }))).toBeUndefined();
  });
});

describe("itemsOf", () => {
  const receipts = [
    R("2026-01-10", [L("HAFERDRINK", 109, { item: "Haferdrink", pack: "1 l", kind: "regular" })], "Penny"),
    R("2026-03-05", [
      L("HAFERDRINK BIO", 218, {
        item: "Haferdrink",
        qty: 2,
        unit: "Stk",
        pack: "1 l",
        discountCents: -40,
        kind: "offer",
      }),
      L("KIWI GOLD", 316, { qty: 4, unit: "Stk", unitCents: 79 }),
      L("PFAND EINWEG", undefined, { depositCents: 75 }),
      L("RABATT", -50),
    ]),
    R("2025-12-02", [L("HAFERDRINK", 129, { item: "haferdrink", pack: "1 l" }), L("KIWI GOLD", 300)], "Lidl"),
  ];
  const items = itemsOf(receipts);

  it("groups by the item key and falls back to the printed name", () => {
    expect(items.map((i) => i.name)).toEqual(["Haferdrink", "KIWI GOLD"]);
    expect(find(items, "Haferdrink")?.purchases).toHaveLength(3);
    expect(find(items, "KIWI GOLD")?.purchases).toHaveLength(2);
  });
  it("leaves out deposit and discount rows", () => {
    expect(items.flatMap((i) => i.purchases.map((p) => p.name))).not.toContain("PFAND EINWEG");
    expect(items.flatMap((i) => i.purchases.map((p) => p.name))).not.toContain("RABATT");
  });
  it("lists the purchases newest first, with chain, kind and price paid", () => {
    const hafer = find(items, "Haferdrink")!;
    expect(hafer.purchases.map((p) => [p.date, p.chain, p.kind, p.totalCents])).toEqual([
      ["2026-03-05", "REWE", "offer", 218],
      ["2026-01-10", "Penny", "regular", 109],
      ["2025-12-02", "Lidl", "", 129],
    ]);
  });
  it("sums up the unit prices: last, lowest and highest with date and store", () => {
    const s = find(items, "Haferdrink")!.summary;
    expect(s.count).toBe(3);
    expect(s.per).toBe("l");
    expect(s.last).toMatchObject({ cents: 109, date: "2026-03-05", chain: "REWE", kind: "offer" });
    expect(s.lowest).toMatchObject({ cents: 109, date: "2026-03-05" });
    expect(s.highest).toMatchObject({ cents: 129, date: "2025-12-02", chain: "Lidl" });
  });
  it("never mixes base units in the summary", () => {
    const mixed = itemsOf([
      R("2026-01-01", [L("KÄSE", 300, { item: "Käse", qty: 250, unit: "g" })]),
      R("2026-02-01", [L("KÄSE", 250, { item: "Käse" })]),
      R("2026-03-01", [L("KÄSE", 310, { item: "Käse", qty: 250, unit: "g" })]),
    ])[0];
    expect(mixed.summary.per).toBe("kg");
    expect(mixed.summary.count).toBe(3);
    expect([mixed.summary.lowest?.cents, mixed.summary.highest?.cents]).toEqual([1200, 1240]);
    // The piece price stays in the purchase, out of the summary.
    expect(mixed.purchases.find((p) => p.date === "2026-02-01")?.unitPrice?.per).toBe("piece");
  });
  it("lists a line whose discount takes the price to 0 but keeps it out of the summary", () => {
    const i = itemsOf([
      R("2026-01-01", [L("GRATIS", 0, { item: "Probe", qty: 1, unitCents: 100, discountCents: -100 })]),
    ])[0];
    expect(i.purchases).toHaveLength(1);
    expect(i.summary).toEqual({ count: 1 });
  });
  it("lists a line without a usable price but keeps it out of the summary", () => {
    const i = itemsOf([
      R("2026-01-01", [L("PROBE", 0, { item: "Probe" })]),
      R("2026-02-01", [L("PROBE", 100, { item: "Probe" })]),
    ])[0];
    expect(i.purchases).toHaveLength(2);
    expect(i.summary).toMatchObject({ count: 2, last: { cents: 100 } });
    expect(itemsOf([R("2026-01-01", [L("PROBE", 0, { item: "Probe" })])])[0].summary).toEqual({ count: 1 });
  });
  it("sorts by the number of purchases, then by name", () => {
    const sorted = itemsOf([
      R("2026-01-01", [L("B", 1, { item: "Birne" }), L("A", 1, { item: "Apfel" }), L("C", 1, { item: "Citrone" })]),
      R("2026-01-02", [L("C", 1, { item: "Citrone" })]),
    ]);
    expect(sorted.map((i) => i.name)).toEqual(["Citrone", "Apfel", "Birne"]);
  });
  it("counts a receipt in two places once (through the history reading)", () => {
    const entry = (path: string): ReceiptEntry => ({
      path,
      fields: {
        chain: "REWE",
        date: "2026-03-05",
        time: "",
        total: "1.00",
        currency: "EUR",
        deposit: "",
        dedup: "d1",
        original: "",
      },
      lines: [L("MILCH", 100, { item: "Milch" })],
    });
    const notes = readHistory([entry("A/2026/x.md"), entry("B/2026/x.md")]);
    expect(itemsOf(notes.receipts)[0].purchases).toHaveLength(1);
  });
  it("leaves out receipts whose table is not read", () => {
    expect(itemsOf([R("2026-01-01", [], "REWE", { lines: undefined })])).toEqual([]);
  });
});

describe("itemsOfYear and searchItems", () => {
  const items = itemsOf([
    R("2026-01-10", [L("MILCH", 100, { item: "Milch" }), L("ÄPFEL", 200, { item: "Äpfel" })]),
    R("2025-12-02", [L("MILCH", 90, { item: "Milch" }), L("KAFFEE", 500, { item: "Kaffee" })]),
  ]);
  it("takes the purchases and the summary of the year alone", () => {
    const y = itemsOfYear(items, 2026);
    expect(y.map((i) => i.name)).toEqual(["Äpfel", "Milch"]);
    expect(find(y, "Milch")?.summary.last?.cents).toBe(100);
    expect(itemsOfYear(items, 2025).map((i) => i.name)).toEqual(["Kaffee", "Milch"]);
  });
  it("searches by name, ignoring case and accents, and by a printed name", () => {
    expect(searchItems(items, "apfel").map((i) => i.name)).toEqual(["Äpfel"]);
    expect(searchItems(items, "  ").length).toBe(3);
    expect(searchItems(items, "kaff").map((i) => i.name)).toEqual(["Kaffee"]);
    expect(searchItems(items, "nope")).toEqual([]);
  });
});
