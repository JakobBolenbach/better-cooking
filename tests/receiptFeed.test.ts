// Which lines of a receipt feed the price book and which stop carries them (ADR 0014 "Price book feed", part 6). The receipts here are invented.
import { describe, expect, it } from "vitest";
import { amountKey, eligibleStop, feedRowOf, feedRowsOf } from "../src/receiptFeed";
import type { ReceiptLine } from "../src/receipts/types";

const line = (o: Partial<ReceiptLine>): ReceiptLine => ({
  name: "HAFERDRINK",
  totalCents: 129,
  pack: "1 l",
  item: "Haferdrink",
  kind: "regular",
  ...o,
});

describe("feedRowOf: only a line the user confirmed as regular price with a pack size", () => {
  it("takes a single piece with its pack, at the line total", () => {
    expect(feedRowOf(line({}))).toEqual({ item: "Haferdrink", cents: 129, pack: "1 l", loose: false });
  });
  it("takes the unit price of a quantity line, not the line total", () => {
    expect(feedRowOf(line({ qty: 2, unit: "Stk", unitCents: 129, totalCents: 258 }))?.cents).toBe(129);
  });
  it("takes the price per kg of a weighed line as loose goods, with or without a pack", () => {
    const weighed = line({
      name: "BANANEN",
      item: "Banane",
      pack: "",
      qty: 0.792,
      unit: "kg",
      unitCents: 249,
      totalCents: 197,
    });
    expect(feedRowOf(weighed)).toEqual({ item: "Banane", cents: 249, pack: "", loose: true });
  });
  it("gives no row for an offer line, an unconfirmed line, or a line with a discount of its own", () => {
    expect(feedRowOf(line({ kind: "offer" }))).toBeUndefined();
    expect(feedRowOf(line({ kind: "" }))).toBeUndefined();
    expect(feedRowOf(line({ discountCents: -40 }))).toBeUndefined();
  });
  it("gives no row without an item key, without a pack (a piece price cannot price a weight), or with a pack that is no content", () => {
    expect(feedRowOf(line({ item: "" }))).toBeUndefined();
    expect(feedRowOf(line({ pack: "" }))).toBeUndefined();
    expect(feedRowOf(line({ pack: "per kg" }))).toBeUndefined();
    expect(feedRowOf(line({ pack: "je Stück" }))).toBeUndefined();
    expect(feedRowOf(line({ pack: "viel" }))).toBeUndefined();
  });
  it("gives no row for a deposit, a line without a price, or a quantity line without a unit price", () => {
    expect(feedRowOf(line({ depositCents: 25 }))).toBeUndefined();
    expect(feedRowOf(line({ totalCents: undefined }))).toBeUndefined();
    expect(feedRowOf(line({ qty: 3, totalCents: 387 }))).toBeUndefined();
  });
  it("gives no row for a return or a free line, weighed or not: only an amount above zero is a regular price", () => {
    for (const totalCents of [-197, 0]) {
      expect(feedRowOf(line({ unit: "kg", qty: 0.792, unitCents: 249, totalCents }))).toBeUndefined();
      expect(feedRowOf(line({ unitCents: 129, totalCents }))).toBeUndefined();
    }
  });
  it("feedRowsOf keeps the order of the lines", () => {
    const rows = feedRowsOf({
      chain: "REWE",
      date: "2026-12-04",
      totalCents: 0,
      payment: [],
      vatTable: [],
      parser: "x",
      lines: [line({ item: "Quark", pack: "250 g" }), line({ kind: "offer" }), line({})],
    });
    expect(rows.map((r) => r.item)).toEqual(["Quark", "Haferdrink"]);
  });
});

describe("amountKey", () => {
  it("is the same for 1 l and 1000 ml, and differs for another amount", () => {
    expect(amountKey("1 l", "Milch")).toBe(amountKey("1000 ml", "Milch"));
    expect(amountKey("0,5 l", "Milch")).not.toBe(amountKey("1 l", "Milch"));
  });
  it("keeps loose goods and a pack of the same weight apart", () => {
    expect(amountKey("per kg", "Banane")).not.toBe(amountKey("1 kg", "Banane"));
    expect(amountKey("je kg", "Banane")).toBe(amountKey("per kg", "Banane"));
  });
  it("has no key for an amount that cannot be read", () => {
    expect(amountKey("viel", "Milch")).toBeUndefined();
  });
});

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const FRONT = "---\nplace: Köln\nplace-coordinates: [50.94, 6.96]\nradius: 15\n---\n";
const note = (rows: string[], front = FRONT) => `${front}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n`;

describe("eligibleStop: the first stop of the table that is in use, has a name and belongs to the chain", () => {
  it("takes a stop with Use yes, and the first one in table order", () => {
    const text = note(["| REWE | REWE Süd | x |  |  | yes |", "| REWE | REWE Nord | y |  |  | yes |"]);
    expect(eligibleStop(text, "REWE")).toBe("REWE Süd");
  });
  it("takes an auto stop inside the radius", () => {
    expect(eligibleStop(note(["| REWE | REWE Nah | x | 50.95000, 6.96000 |  | auto |"]), "REWE")).toBe("REWE Nah");
  });
  it("skips an auto stop without coordinates", () => {
    expect(eligibleStop(note(["| REWE | REWE Süd | x |  |  | auto |"]), "REWE")).toBeUndefined();
  });
  it("skips an auto stop outside the radius, but takes the next stop that is in use", () => {
    const far = "| REWE | REWE Fern | x | 53.55000, 10.00000 |  | auto |";
    expect(eligibleStop(note([far]), "REWE")).toBeUndefined();
    expect(eligibleStop(note([far, "| REWE | REWE Süd | x |  |  | yes |"]), "REWE")).toBe("REWE Süd");
  });
  it("skips a stop set to no", () => {
    expect(eligibleStop(note(["| REWE | REWE Süd | x |  |  | no |"]), "REWE")).toBeUndefined();
  });
  it("skips a stop with no name", () => {
    expect(eligibleStop(note(["| REWE |  | x |  |  | yes |"]), "REWE")).toBeUndefined();
  });
  it("does not take a stop of another chain, also when another chain's stop of the same name comes first", () => {
    expect(eligibleStop(note(["| Penny | Markt | x |  |  | yes |"]), "REWE")).toBeUndefined();
    const text = note(["| Penny | Markt | x |  |  | yes |", "| REWE | Markt | y |  |  | yes |"]);
    expect(eligibleStop(text, "REWE")).toBeUndefined();
    expect(eligibleStop(text, "Penny")).toBe("Markt");
  });
  it("takes a built chain by its name and reads no stop from a legacy section", () => {
    expect(eligibleStop(note(["| Penny | Penny Mitte | x |  |  | yes |"]), "PENNY")).toBe("Penny Mitte");
    expect(eligibleStop("# Stores\n\n## REWE Süd\n- Chain: rewe\n", "REWE")).toBeUndefined();
  });
  it("is undefined without a note, a stop or a chain", () => {
    expect(eligibleStop("", "REWE")).toBeUndefined();
    expect(eligibleStop(note(["| REWE | REWE Süd | x |  |  | yes |"]), "")).toBeUndefined();
  });
});
