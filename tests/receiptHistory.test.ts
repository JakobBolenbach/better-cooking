// The pure history (ADR 0014 "History view"): months, chains, categories, deposit, the year, EUR only, one receipt in two places counted once, possible doubles.
// All receipts are invented.
import { describe, expect, it } from "vitest";
import { readHistory, summarize, yearsOf, categoryOf, type HistoryReceipt } from "../src/receiptHistory";
import type { ReceiptEntry, ReceiptFields } from "../src/receiptIndex";
import type { ReceiptLine } from "../src/receipts/types";

const fields = (o: Partial<ReceiptFields> = {}): ReceiptFields => ({
  chain: "REWE",
  date: "2026-03-05",
  time: "",
  total: "10.00",
  currency: "EUR",
  deposit: "",
  dedup: "",
  original: "",
  ...o,
});
const entry = (path: string, o: Partial<ReceiptFields> = {}, lines?: ReceiptLine[]): ReceiptEntry => ({
  path,
  fields: fields(o),
  ...(lines ? { lines } : {}),
});
const line = (name: string, totalCents: number, o: Partial<ReceiptLine> = {}): ReceiptLine => ({
  name,
  totalCents,
  pack: "",
  item: "",
  kind: "",
  ...o,
});
const receipt = (o: Partial<HistoryReceipt> = {}): HistoryReceipt => ({
  path: "a.md",
  chain: "REWE",
  date: "2026-03-05",
  totalCents: 1000,
  depositCents: 0,
  ...o,
});

describe("readHistory", () => {
  it("reads the fields as money and leaves out what is not a number, counting it", () => {
    const h = readHistory([
      entry("K/2026/a.md", { total: "12,34" }),
      entry("K/2026/b.md", { total: "n/a" }),
      entry("K/2026/c.md", { date: "2026-13-40" }),
    ]);
    expect(h.receipts.map((r) => r.totalCents)).toEqual([1234]);
    expect(h.unreadable).toEqual(["K/2026/b.md", "K/2026/c.md"]);
  });

  it("does not turn a deposit that is not a number into 0: the note is left out, named", () => {
    const h = readHistory([entry("K/2026/a.md", { deposit: "n/a" }), entry("K/2026/b.md", { deposit: "0,25" })]);
    expect(h.unreadable).toEqual(["K/2026/a.md"]);
    expect(h.receipts.map((r) => r.depositCents)).toEqual([25]);
  });

  it("counts EUR only: another currency is left out and counted, no currency counts as EUR", () => {
    const h = readHistory([entry("a.md"), entry("b.md", { currency: "USD" }), entry("c.md", { currency: "" })]);
    expect(h.receipts.map((r) => r.path)).toEqual(["a.md", "c.md"]);
    expect(h.foreign).toEqual(["b.md"]);
  });

  it("counts a receipt in two places once: same year folder, file name and dedup", () => {
    const h = readHistory([
      entry("Privat/Kassenbons/2026/2026-03-05 REWE abc123.md", { dedup: "d1" }),
      entry("Better Cooking/Privat/Kassenbons/2026/2026-03-05 REWE abc123.md", { dedup: "d1" }),
    ]);
    expect(h.receipts).toHaveLength(1);
    expect(h.twice).toEqual(["Privat/Kassenbons/2026/2026-03-05 REWE abc123.md"]);
    expect(h.possibleDoubles).toEqual([]);
  });

  it("counts two purchases with the same dedup and another file name twice and names them as possible doubles", () => {
    const h = readHistory([
      entry("K/2026/2026-03-05 REWE abc123.md", { dedup: "d1" }),
      entry("K/2026/2026-03-05 REWE abc123 (conflicted copy).md", { dedup: "d1" }),
      entry("K/2026/2026-03-06 Penny ffffff.md", { dedup: "d2" }),
    ]);
    expect(h.receipts).toHaveLength(3);
    expect(h.possibleDoubles).toEqual([
      ["K/2026/2026-03-05 REWE abc123 (conflicted copy).md", "K/2026/2026-03-05 REWE abc123.md"],
    ]);
  });

  it("does not take the same file name in another year folder for one receipt", () => {
    const h = readHistory([
      entry("K/2025/2026-03-05 REWE abc123.md", { dedup: "d1" }),
      entry("K/2026/2026-03-05 REWE abc123.md", { dedup: "d1" }),
    ]);
    expect(h.receipts).toHaveLength(2);
  });
});

describe("summarize", () => {
  it("lists the years latest first", () => {
    expect(yearsOf([receipt({ date: "2025-12-31" }), receipt({ date: "2026-01-01" }), receipt()])).toEqual([
      2026, 2025,
    ]);
  });

  it("adds a year by month and by chain, the biggest chain first, and leaves other years out", () => {
    const s = summarize(
      [
        receipt({ totalCents: 1000 }),
        receipt({ path: "b", date: "2026-03-20", totalCents: 500, chain: "Penny" }),
        receipt({ path: "c", date: "2026-11-02", totalCents: 700, chain: "rewe" }),
        receipt({ path: "d", date: "2025-03-02", totalCents: 9999 }),
      ],
      2026,
    );
    expect(s.months[2]).toEqual({ cents: 1500, count: 2 });
    expect(s.months[10]).toEqual({ cents: 700, count: 1 });
    expect(s.months[0]).toEqual({ cents: 0, count: 0 });
    expect(s.chains.map((c) => [c.chain, c.cents, c.count])).toEqual([
      ["REWE", 1700, 2],
      ["Penny", 500, 1],
    ]);
    expect(s.totalCents).toBe(2200);
    expect(s.count).toBe(3);
  });

  it("has no categories until every table of the year is read", () => {
    expect(summarize([receipt()], 2026).categories).toBeUndefined();
    expect(summarize([receipt({ lines: [] })], 2026).categories).toBeDefined();
  });

  it("splits by aisle, keeps the deposit out of every category and lets the parts add up to the total", () => {
    const s = summarize(
      [
        receipt({
          totalCents: 1000,
          depositCents: 25,
          lines: [
            line("KIWI GOLD", 316, { item: "Kiwi" }),
            line("HAFERDRINK", 218, { item: "Haferdrink" }),
            line("PFAND EINWEG", 0, { totalCents: undefined, depositCents: 25 }),
            line("Mitarbeiterrabatt 5%", -45),
            line("GRUENDLICH UNBEKANNT", 300),
          ],
        }),
      ],
      2026,
    );
    const by = Object.fromEntries((s.categories ?? []).map((c) => [c.aisle, c.cents]));
    expect(by.produce).toBe(316);
    expect(by.other).toBe(300 - 45 + (1000 - (316 + 218 + 25 - 45 + 300)));
    expect(s.depositCents).toBe(25);
    expect((s.categories ?? []).reduce((a, c) => a + c.cents, 0) + s.depositCents).toBe(s.totalCents);
  });

  it("puts what a note without a table does not explain into other, with its front matter deposit on its own", () => {
    const s = summarize([receipt({ totalCents: 800, depositCents: 100, lines: [] })], 2026);
    expect(s.categories).toEqual([{ aisle: "other", cents: 700 }]);
    expect(s.depositCents).toBe(100);
  });

  it("shows no category whose lines add up to 0 (a return cancels a purchase)", () => {
    const s = summarize(
      [
        receipt({
          totalCents: 0,
          lines: [line("Apfel", 300, { item: "Apfel" }), line("Apfel", -300, { item: "Apfel" })],
        }),
      ],
      2026,
    );
    expect(s.categories).toEqual([]);
  });

  it("orders the categories like the walk through the store", () => {
    const s = summarize(
      [receipt({ lines: [line("Zahnpasta", 100, { item: "Zahnpasta" }), line("Apfel", 200, { item: "Apfel" })] })],
      2026,
    );
    expect(s.categories?.map((c) => c.aisle)).toEqual(["produce", "household", "other"]);
  });
});

describe("categoryOf", () => {
  it("goes by the item first, then by the printed name", () => {
    expect(categoryOf(line("XY 123", 100, { item: "Milch" }))).toBe("dairy");
    expect(categoryOf(line("Bananen", 100))).toBe("produce");
  });
});
