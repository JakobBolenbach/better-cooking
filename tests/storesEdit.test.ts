import { describe, expect, it } from "vitest";
import { applyStoresEdit, priceProblems, type StoresEdit } from "../src/storesEdit";
import { parseStoresNote } from "../src/storesNote";
import type { PriceFields } from "../src/storesCells";

const base: PriceFields = {
  store: "Lidl",
  item: "Milch",
  brand: "",
  price: "1,09",
  amount: "1 l",
  from: "",
  until: "",
  seen: "26.11.2026",
  source: "receipt",
  appOnly: false,
};
const NOTE = `# Stores

Some text of mine, with a | pipe.

## Lidl
- Place: Berlin
- Tip: Plus card
my own line

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milch |  | 1,09 € | 1 l |  |  | 26.11.2026 | receipt |
| Lidl | Milch |  | 1,09 € | 1 l |  |  | 26.11.2026 | receipt |

After the table.
`;
const run = (t: string, e: StoresEdit, lang: "de" | "en" = "en") => applyStoresEdit(t, e, lang);
const lines = (t: string) => t.split("\n");

describe("round trip: nothing else changes", () => {
  it("returns the same text for edits that change nothing", () => {
    const n = parseStoresNote(NOTE);
    expect(run(NOTE, { kind: "saveStore", name: "Lidl", place: "Berlin", km: undefined })).toBe(NOTE);
    expect(run(NOTE, { kind: "editPrice", raw: n.prices[0].raw, nth: 0, fields: n.prices[0].fields })).toBe(NOTE);
    expect(run(NOTE, { kind: "removePrice", raw: "| gone |", nth: 0 })).toBe(NOTE);
    expect(run(NOTE, { kind: "addPrice", fields: { ...base, price: "x" } })).toBe(NOTE);
  });
  it("keeps CRLF endings of untouched lines", () => {
    const crlf = NOTE.replace(/\n/g, "\r\n");
    const out = run(crlf, { kind: "saveStore", name: "Lidl", place: "Berlin", km: 2 });
    expect(out).toContain("- Distance: 2 km\r\n");
    expect(out.replace("- Distance: 2 km\r\n", "")).toBe(crlf);
  });
});

describe("stores", () => {
  it("adds a distance line below the place line and nothing else", () => {
    const out = run(NOTE, { kind: "saveStore", name: "Lidl", place: "Berlin", km: 1.5 });
    expect(out).toBe(NOTE.replace("- Place: Berlin\n", "- Place: Berlin\n- Distance: 1.5 km\n"));
  });
  it("writes labels in the note language and changes a changed value in place", () => {
    const de = run("## Aldi\n- Ort: Alt\n", { kind: "saveStore", name: "Aldi", place: "Neu", km: 2.5 }, "de");
    expect(de).toBe("## Aldi\n- Ort: Neu\n- Entfernung: 2,5 km\n");
  });
  it("removes a line when the value is emptied; tips stay", () => {
    const out = run(NOTE, { kind: "saveStore", name: "Lidl", place: "", km: undefined });
    expect(out).toBe(NOTE.replace("- Place: Berlin\n", ""));
  });
  it("adds a new store before the price book, with a blank line, new note too", () => {
    const out = run(NOTE, { kind: "saveStore", name: "Aldi", place: "Hamburg", km: 0 });
    expect(out).toContain("my own line\n\n## Aldi\n- Place: Hamburg\n- Distance: 0 km\n\n## Prices");
    expect(run("# Stores\n", { kind: "saveStore", name: "Aldi" })).toBe("# Stores\n\n## Aldi\n");
    expect(run("", { kind: "saveStore", name: "Aldi", km: 1 })).toBe("## Aldi\n- Distance: 1 km\n");
  });
  it("renaming changes the heading and the store cell of its rows, not other stores", () => {
    const t = run(NOTE, { kind: "addPrice", fields: { ...base, store: "Aldi" } });
    const out = run(t, { kind: "saveStore", name: "Lidl Süd", was: "Lidl", place: "Berlin" });
    const r = parseStoresNote(out);
    expect(r.stores.map((s) => s.name)).toEqual(["Lidl Süd", "Aldi"]);
    expect(r.prices.map((p) => p.fields.store)).toEqual(["Lidl Süd", "Lidl Süd", "Aldi"]);
  });
  it("does not rename onto another store", () => {
    const t = "## A\n\n## B\n";
    expect(run(t, { kind: "saveStore", name: "b", was: "A" })).toBe(t);
  });
  it("gives a store only named in the price book its section", () => {
    const t = "| Store | Item | Price |\n|---|---|---|\n| Rewe | Mehl | 1 |\n";
    const out = run(t, { kind: "saveStore", name: "Rewe", was: "Rewe", km: 2 });
    expect(parseStoresNote(out).stores).toMatchObject([{ name: "Rewe", km: 2, inNote: true }]);
    expect(out).toContain("| Rewe | Mehl | 1 |");
  });
  it("removes a store with its rows; a section with text of the user keeps heading and text", () => {
    const out = run(NOTE, { kind: "removeStore", name: "Lidl" });
    expect(out).toBe(NOTE.replace("- Place: Berlin\n", "").replace(/\| Lidl .*\n/g, ""));
    const plain = "## A\n- Place: x\n\n## B\n- Distance: 2 km\n";
    expect(run(plain, { kind: "removeStore", name: "A" })).toBe("## B\n- Distance: 2 km\n");
    expect(run(plain, { kind: "removeStore", name: "B" })).toBe("## A\n- Place: x\n");
  });
  it("defuses names and places", () => {
    const out = run("", { kind: "saveStore", name: "[[Evil]] `x`", place: "[[a]] %% :: <script>" });
    expect(out).not.toMatch(/\[\[|(?<!\\)`|%%|::|<script/);
    expect(out.split("\n")).toHaveLength(3);
  });
  it("does not touch headings inside code fences", () => {
    const t = "```\n## Lidl\n- Place: x\n```\n";
    expect(run(t, { kind: "saveStore", name: "Lidl", place: "y" })).toContain("```\n\n## Lidl\n- Place: y\n");
    expect(run(t, { kind: "saveStore", name: "Lidl", place: "y" }).startsWith(t.slice(0, -4))).toBe(true);
  });
});

describe("price rows", () => {
  it("adds a row after the last row, in the note language", () => {
    const out = run(NOTE, { kind: "addPrice", fields: { ...base, item: "Brot", price: "2.5", seen: "" } }, "de");
    expect(out).toContain(
      "| 2,50 | 1 l |  |  |  | receipt |\n\nAfter"
        .replace("receipt", "Kassenbon")
        .replace("| 2,50", "| Lidl | Brot |  | 2,50"),
    );
  });
  it("creates the table with headers of the note language when there is none", () => {
    const de = run("# Läden\n", { kind: "addPrice", fields: base }, "de");
    expect(de).toBe(
      "# Läden\n\n## Preise\n\n| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Lidl | Milch |  | 1,09 | 1 l |  |  | 2026-11-26 | Kassenbon |\n",
    );
    expect(parseStoresNote(de).prices[0].row?.price).toBe(1.09);
  });
  it("escapes pipes and defuses text, app-only gets the suffix", () => {
    const out = run("", {
      kind: "addPrice",
      fields: { ...base, item: "A | B\n[[x]]", brand: "- Marke `c`", source: "flyer", appOnly: true },
    });
    const row = lines(out).find((l) => l.startsWith("| Lidl"))!;
    expect(row.split(/(?<!\\)\|/)).toHaveLength(11);
    expect(row).not.toMatch(/\[\[|(?<!\\)`/);
    expect(row).toContain("flyer (app)");
    const back = parseStoresNote(out).prices[0].fields;
    expect(back.item).toBe("A | B [​[x]​]");
    expect(back.brand).toBe("- Marke \\`c\\`");
    expect(back.appOnly).toBe(true);
  });
  it("edits only the changed cells of the right one of two identical rows", () => {
    const n = parseStoresNote(NOTE);
    const out = run(NOTE, {
      kind: "editPrice",
      raw: n.prices[1].raw,
      nth: 1,
      fields: { ...n.prices[1].fields, brand: "Milbona" },
    });
    expect(lines(out)).toEqual(
      lines(NOTE).map((l, i) =>
        i === lines(NOTE).lastIndexOf(n.prices[1].raw)
          ? "| Lidl | Milch | Milbona | 1,09 € | 1 l |  |  | 26.11.2026 | receipt |"
          : l,
      ),
    );
  });
  it("removes the nth identical row only; a stale raw does nothing", () => {
    const n = parseStoresNote(NOTE);
    const out = run(NOTE, { kind: "removePrice", raw: n.prices[0].raw, nth: 1 });
    expect(lines(out).filter((l) => l.startsWith("| Lidl"))).toHaveLength(1);
    expect(run(NOTE, { kind: "editPrice", raw: "| old |", nth: 0, fields: base })).toBe(NOTE);
  });
  it("keeps unknown columns and writes columns in the order of the header", () => {
    const t = "| Price | Note | Item | Store |\n|---|---|---|---|\n| 2,5 | keep | Butter | Penny |\n";
    const n = parseStoresNote(t);
    const out = run(t, {
      kind: "editPrice",
      raw: n.prices[0].raw,
      nth: 0,
      fields: { ...n.prices[0].fields, price: "3" },
    });
    expect(out).toBe("| Price | Note | Item | Store |\n|---|---|---|---|\n| 3.00 | keep | Butter | Penny |\n");
  });
  it("names the problems of a row", () => {
    expect(priceProblems({ ...base, store: " ", item: "", price: "x", from: "soon", until: "2026-13-40" })).toEqual([
      "store",
      "item",
      "price",
      "from",
      "until",
    ]);
    expect(priceProblems(base)).toEqual([]);
  });
  it("refuses an unreadable date instead of writing it", () => {
    expect(run(NOTE, { kind: "addPrice", fields: { ...base, until: "soon" } })).toBe(NOTE);
  });
});
