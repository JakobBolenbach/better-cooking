// What a receipt does to the price book (ADR 0014 "Price book feed", part 6): rows of its own note are replaced, a later receipt replaces an older
// row of the same chain, item and amount, an older receipt never replaces a newer one, and hand rows (also those with the word Kassenbon, and a
// link to a note that is no marked receipt) are never changed. The notes and receipts here are invented.
import { describe, expect, it } from "vitest";
import type { FeedRow } from "../src/receiptFeed";
import { feedStoresNote, type FeedRequest } from "../src/receiptFeedWrite";
import { parseStoresNote, plannerData } from "../src/storesNote";

const STOPS =
  "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n" +
  "| REWE | REWE Süd | x |  |  | yes |\n| Penny | Penny Mitte | y |  |  | yes |\n";
const PRICES =
  "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n";
const noteOf = (rows: string[], stops = STOPS) =>
  `# Stores\n\n## Branches\n\n${stops}\n## Prices\n\n${PRICES}${rows.join("\n")}\n`;

/** The notes of the vault: R1 and R2 are marked receipts, R3 too; NOTBON is a note without the marker (owner undefined). */
const OWNER: Record<string, string> = { R1: "Bons/R1.md", R2: "Bons/R2.md", R3: "Bons/R3.md" };
const req = (rows: FeedRow[], o: Partial<FeedRequest> = {}): FeedRequest => ({
  note: "R2",
  notePath: "Bons/R2.md",
  chain: "REWE",
  date: "2026-12-04",
  rows,
  owner: (t) => OWNER[t],
  ...o,
});
const milk: FeedRow = { item: "Milch", cents: 109, pack: "1 l", loose: false };
const banana: FeedRow = { item: "Banane", cents: 249, pack: "", loose: true };
const feed = (text: string, rows: FeedRow[], o: Partial<FeedRequest> = {}, lang: "en" | "de" = "en") =>
  feedStoresNote(text, req(rows, o), lang);
const rowsOf = (text: string) => parseStoresNote(text).prices.map((p) => p.raw);

describe("the rows that are written", () => {
  it("adds a row per line with the first eligible stop, Seen and the link as source", () => {
    const { text, summary } = feed(noteOf([]), [milk, banana]);
    expect(summary).toMatchObject({ added: 2, updated: 0, removed: 0, skipped: 0 });
    const fields = parseStoresNote(text).prices.map((p) => p.fields);
    expect(fields[0]).toMatchObject({
      store: "REWE Süd",
      item: "Milch",
      price: "1.09",
      amount: "1 l",
      from: "",
      until: "",
      seen: "2026-12-04",
      source: "receipt",
      note: "R2",
    });
    expect(fields[1]).toMatchObject({ item: "Banane", amount: "per kg", price: "2.49" });
    expect(plannerData(parseStoresNote(text)).prices.map((p) => [p.item, p.source, p.from, p.until])).toEqual([
      ["milch", "receipt", undefined, undefined],
      ["bana", "receipt", undefined, undefined],
    ]);
  });
  it("writes the German words in a German note", () => {
    const de = noteOf([]).replace(
      "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
      "| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |",
    );
    const { text } = feed(de, [banana], {}, "de");
    expect(text).toContain("| je kg |");
    expect(text).toContain("Kassenbon [[R2]]");
  });
  it("writes the lowest price when two lines have the same item and pack", () => {
    const { text, summary } = feed(noteOf([]), [milk, { ...milk, cents: 99 }]);
    expect(summary.added).toBe(1);
    expect(parseStoresNote(text).prices[0].fields.price).toBe("0.99");
  });
  it("writes nothing and says so when no stop of the chain is in use", () => {
    const text = noteOf([], STOPS.replace("| yes |\n| Penny", "| no |\n| Penny"));
    const out = feed(text, [milk]);
    expect(out.text).toBe(text);
    expect(out.summary.noStop).toBe(true);
  });
});

describe("hand rows are never changed", () => {
  const hand = "| REWE Süd | Milch |  | 1,59 € | 1 l |  |  | 2026-11-01 | Kassenbon |";
  const typed = "| REWE Süd | Milch |  | 1,59 € | 1 l |  |  | 2026-11-01 | receipt |";
  const manual = "| REWE Süd | Milch |  | 1,59 € | 1 l |  |  | 2026-11-01 | manual |";
  const dead = "| REWE Süd | Milch |  | 1,59 € | 1 l |  |  | 2026-11-01 | receipt [[GONE]] |";
  const plain = "| REWE Süd | Milch |  | 1,59 € | 1 l |  |  | 2026-11-01 | receipt [[NOTBON]] |";
  it.each([hand, typed, manual, dead, plain])("keeps %s and adds the receipt's row beside it", (row) => {
    const { text, summary } = feed(noteOf([row]), [milk]);
    expect(rowsOf(text)[0]).toBe(row);
    expect(rowsOf(text)).toHaveLength(2);
    expect(summary).toMatchObject({ added: 1, removed: 0, updated: 0 });
  });
  it("keeps a hand row of the same note's source words when the same note is fed again", () => {
    const first = feed(noteOf([hand]), [milk]).text;
    const again = feed(first, [milk]);
    expect(again.text).toBe(first);
    expect(rowsOf(again.text)[0]).toBe(hand);
  });
});

describe("a later receipt replaces an older row, never the other way round", () => {
  const old = "| REWE Süd | Milch |  | 0,99 | 1 l |  |  | 2026-11-01 | receipt [[R1]] |";
  it("replaces the row of an older receipt of the same chain, item and amount", () => {
    const { text, summary } = feed(noteOf([old]), [milk]);
    expect(summary).toMatchObject({ added: 1, removed: 1, skipped: 0 });
    expect(rowsOf(text)).toHaveLength(1);
    expect(parseStoresNote(text).prices[0].fields).toMatchObject({ price: "1.09", note: "R2", seen: "2026-12-04" });
  });
  it("replaces an older row of another stop of the same chain", () => {
    const rows = [old.replace("REWE Süd", "REWE Nord")];
    const text = noteOf(rows, STOPS + "| REWE | REWE Nord | z |  |  | yes |\n");
    const out = feed(text, [milk]);
    expect(out.summary).toMatchObject({ added: 1, removed: 1 });
    expect(rowsOf(out.text)).toHaveLength(1);
  });
  it("does not replace a newer row, and writes no row of its own for that key", () => {
    const newer = old.replace("2026-11-01", "2026-12-20");
    const text = noteOf([newer]);
    const out = feed(text, [milk, banana]);
    expect(out.summary).toMatchObject({ added: 1, removed: 0, skipped: 1 });
    expect(rowsOf(out.text)[0]).toBe(newer);
    expect(rowsOf(out.text)).toHaveLength(2);
  });
  it("keeps the row of the same day and adds its own (the lowest price counts)", () => {
    const same = old.replace("2026-11-01", "2026-12-04");
    const out = feed(noteOf([same]), [milk]);
    expect(out.summary).toMatchObject({ added: 1, removed: 0, skipped: 0 });
    expect(rowsOf(out.text)).toHaveLength(2);
    expect(rowsOf(out.text)[0]).toBe(same);
  });
  it("does not touch a row of another amount, so 0.5 l does not push out the 1 l row", () => {
    const half = { ...milk, pack: "0,5 l", cents: 69 };
    const text = noteOf([old]);
    const out = feed(text, [half]);
    expect(out.summary).toMatchObject({ added: 1, removed: 0 });
    expect(rowsOf(out.text)[0]).toBe(old);
  });
  it("sees 1000 ml and 1 l as one amount", () => {
    const out = feed(noteOf([old.replace("1 l", "1000 ml")]), [milk]);
    expect(out.summary).toMatchObject({ added: 1, removed: 1 });
  });
  it("does not touch a row of another chain, nor a row of a store that is no stop of the chain", () => {
    const penny = old.replace("REWE Süd", "Penny Mitte");
    const shop = old.replace("REWE Süd", "Kiosk");
    const out = feed(noteOf([penny, shop]), [milk]);
    expect(out.summary).toMatchObject({ added: 1, removed: 0 });
    expect(rowsOf(out.text).slice(0, 2)).toEqual([penny, shop]);
  });
  it("treats an older row without a Seen date as older", () => {
    const out = feed(noteOf([old.replace("2026-11-01", "")]), [milk]);
    expect(out.summary).toMatchObject({ added: 1, removed: 1 });
  });
});

describe("a review of the same receipt again", () => {
  const first = () => feed(noteOf([]), [milk, banana]).text;
  it("changes nothing when the result is the same", () => {
    const text = first();
    const again = feed(text, [milk, banana]);
    expect(again.text).toBe(text);
    expect(again.summary).toEqual({ added: 0, updated: 0, removed: 0, skipped: 0 });
  });
  it("updates a row whose price was corrected, whatever the date", () => {
    const text = first();
    const out = feed(text, [{ ...milk, cents: 119 }, banana], { date: "2026-01-01" });
    expect(out.summary).toMatchObject({ updated: 2, added: 0, removed: 0 });
    expect(parseStoresNote(out.text).prices.map((p) => [p.fields.price, p.fields.seen])).toEqual([
      ["1.19", "2026-01-01"],
      ["2.49", "2026-01-01"],
    ]);
  });
  it("removes the row of a line that no longer qualifies, and only that one", () => {
    const hand = "| REWE Süd | Brot |  | 2,99 | 500 g |  |  | 2026-11-01 | Kassenbon |";
    const text = first().replace(PRICES, PRICES + hand + "\n");
    const out = feed(text, [banana]);
    expect(out.summary).toMatchObject({ removed: 1, added: 0 });
    expect(parseStoresNote(out.text).prices.map((p) => p.fields.item)).toEqual(["Brot", "Banane"]);
  });
  it("removes every row of its note when no line qualifies any more", () => {
    const out = feed(first(), []);
    expect(out.summary.removed).toBe(2);
    expect(parseStoresNote(out.text).prices).toEqual([]);
  });
  it("keeps the way the user wrote the link", () => {
    const text = first().replace(/\[\[R2\]\]/g, "[[Bons/R2]]");
    const out = feed(text, [milk, banana], { owner: (t) => (t === "Bons/R2" ? "Bons/R2.md" : OWNER[t]) });
    expect(out.text).toBe(text);
  });
});
