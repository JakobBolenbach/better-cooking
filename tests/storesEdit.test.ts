// The notes are checked as text here. How Obsidian itself renders the tables (escaped pipes, backslashes before a pipe, an added column)
// follows the GFM rules the reader and writer are built on, but is not tested in this suite; it needs a look in Obsidian.
import { describe, expect, it } from "vitest";
import { applyStoresEdit, editStoresNote, priceProblems, reservedStoreName, type StoresEdit } from "../src/storesEdit";
import { parseStoresNote, storeId } from "../src/storesNote";
import { joinRow, splitRow, type PriceFields } from "../src/storesCells";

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
type Lang = "de" | "en";
const run = (t: string, e: StoresEdit, lang: Lang = "en") => applyStoresEdit(t, e, lang);
const result = (t: string, e: StoresEdit, lang: Lang = "en") => editStoresNote(t, e, lang);
const lines = (t: string) => t.split("\n");

/** A save as the form makes it: only the fields given, with the values the note has now as the old ones. */
function save(t: string, name: string, o: { place?: string; km?: number | null; was?: string } = {}): StoresEdit {
  const now = parseStoresNote(t).stores.find((s) => s.id === storeId(o.was ?? name));
  return {
    kind: "saveStore",
    name,
    was: o.was ?? (now ? name : undefined),
    ...(o.place !== undefined ? { place: { from: now?.place ?? "", to: o.place } } : {}),
    ...(o.km !== undefined ? { km: { from: now?.km, to: o.km ?? undefined } } : {}),
  };
}
const saveIn = (t: string, name: string, o: Parameters<typeof save>[2] = {}, lang: Lang = "en") =>
  run(t, save(t, name, o), lang);

describe("round trip: nothing else changes", () => {
  it("returns the same text for edits that change nothing", () => {
    const n = parseStoresNote(NOTE);
    expect(saveIn(NOTE, "Lidl", { place: "Berlin" })).toBe(NOTE);
    expect(run(NOTE, { kind: "editPrice", raw: n.prices[0].raw, nth: 0, fields: n.prices[0].fields })).toBe(NOTE);
    expect(run(NOTE, { kind: "addPrice", fields: { ...base, price: "x" } })).toBe(NOTE);
  });
  it("keeps CRLF endings of untouched lines", () => {
    const crlf = NOTE.replace(/\n/g, "\r\n");
    const out = run(crlf, save(NOTE, "Lidl", { km: 2 }));
    expect(out).toContain("- Distance: 2 km\r\n");
    expect(out.replace("- Distance: 2 km\r\n", "")).toBe(crlf);
  });
});

describe("reasons", () => {
  it("says written, noop, notFound and clash", () => {
    expect(result(NOTE, save(NOTE, "Lidl", { km: 2 })).reason).toBe("written");
    expect(result(NOTE, save(NOTE, "Lidl", { place: "Berlin" })).reason).toBe("noop");
    expect(result(NOTE, { kind: "removePrice", raw: "| gone |", nth: 0 }).reason).toBe("notFound");
    expect(result(NOTE, { kind: "editPrice", raw: "| gone |", nth: 0, fields: base }).reason).toBe("notFound");
    expect(result(NOTE, { kind: "removeStore", name: "Nowhere" }).reason).toBe("notFound");
    expect(result(NOTE, { kind: "saveStore", name: "Lidl", was: "Gone", place: { from: "", to: "x" } }).reason).toBe(
      "notFound",
    );
  });
  it("is a clash when a value is not what the form saw, and writes nothing", () => {
    const stale: StoresEdit = { kind: "saveStore", name: "Lidl", was: "Lidl", place: { from: "Hamburg", to: "Köln" } };
    expect(result(NOTE, stale)).toEqual({ text: NOTE, reason: "clash" });
    expect(result(NOTE, { kind: "saveStore", name: "lidl" }).reason).toBe("clash");
    const t = "## A\n\n## B\n";
    expect(result(t, { kind: "saveStore", name: "b", was: "A" })).toEqual({ text: t, reason: "clash" });
  });
  it("keeps a distance line it cannot read unless the distance is changed", () => {
    const t = "## Lidl\n- Distance: ca. 3 km\n- Place: X\n";
    expect(saveIn(t, "Lidl", { place: "Y" })).toBe("## Lidl\n- Distance: ca. 3 km\n- Place: Y\n");
    expect(saveIn(t, "Lidl", { km: 3 })).toBe("## Lidl\n- Distance: 3 km\n- Place: X\n");
  });
  it("refuses the heading of the price book as a store name", () => {
    expect(reservedStoreName("Preise")).toBe(true);
    expect(result("", { kind: "saveStore", name: "Prices" }).text).toBe("");
  });
});

describe("stores", () => {
  it("adds a distance line below the place line and nothing else", () => {
    expect(saveIn(NOTE, "Lidl", { km: 1.5 })).toBe(
      NOTE.replace("- Place: Berlin\n", "- Place: Berlin\n- Distance: 1.5 km\n"),
    );
  });
  it("writes labels in the language of the note, the device's only for a note that shows none", () => {
    expect(saveIn("## Aldi\n- Ort: Alt\n", "Aldi", { place: "Neu", km: 2.5 }, "en")).toBe(
      "## Aldi\n- Ort: Neu\n- Entfernung: 2,5 km\n",
    );
    expect(saveIn("# Stores\n\n## Aldi\n- Place: Alt\n", "Aldi", { km: 2.5 }, "de")).toBe(
      "# Stores\n\n## Aldi\n- Place: Alt\n- Distance: 2.5 km\n",
    );
    expect(saveIn("", "Aldi", { place: "X" }, "de")).toBe("## Aldi\n- Ort: X\n");
  });
  it("removes a line when the value is emptied; tips stay", () => {
    expect(saveIn(NOTE, "Lidl", { place: "" })).toBe(NOTE.replace("- Place: Berlin\n", ""));
  });
  it("adds a new store before the price book, with a blank line", () => {
    const out = run(NOTE, {
      kind: "saveStore",
      name: "Aldi",
      place: { from: "", to: "Hamburg" },
      km: { from: undefined, to: 0 },
    });
    expect(out).toContain("my own line\n\n## Aldi\n- Place: Hamburg\n- Distance: 0 km\n\n## Prices");
    expect(run("# Stores\n", { kind: "saveStore", name: "Aldi" })).toBe("# Stores\n\n## Aldi\n");
  });
  it("renaming changes the heading and the store cell of its rows, not other stores", () => {
    const t = run(NOTE, { kind: "addPrice", fields: { ...base, store: "Aldi" } });
    const out = saveIn(t, "Lidl Süd", { was: "Lidl" });
    const r = parseStoresNote(out);
    expect(r.stores.map((s) => s.name)).toEqual(["Lidl Süd", "Aldi"]);
    expect(r.prices.map((p) => p.fields.store)).toEqual(["Lidl Süd", "Lidl Süd", "Aldi"]);
  });
  it("gives a store only named in the price book its section", () => {
    const t = "| Store | Item | Price |\n|---|---|---|\n| Rewe | Mehl | 1 |\n";
    const out = saveIn(t, "Rewe", { was: "Rewe", km: 2 });
    expect(parseStoresNote(out).stores).toMatchObject([{ name: "Rewe", km: 2, inNote: true }]);
    expect(out).toContain("| Rewe | Mehl | 1 |");
  });
  it("removes a store with its rows; a section with text of the user keeps heading and text", () => {
    expect(run(NOTE, { kind: "removeStore", name: "Lidl" })).toBe(
      NOTE.replace("- Place: Berlin\n", "").replace(/\| Lidl .*\n/g, ""),
    );
    const plain = "## A\n- Place: x\n\n## B\n- Distance: 2 km\n";
    expect(run(plain, { kind: "removeStore", name: "A" })).toBe("## B\n- Distance: 2 km\n");
    expect(run(plain, { kind: "removeStore", name: "B" })).toBe("## A\n- Place: x\n");
  });
  it("does not remove a prose section that only has the name of a store", () => {
    const t = "## Aldi\nAldi is far away.\n";
    expect(result(t, { kind: "removeStore", name: "Aldi" }).reason).toBe("notFound");
  });
  it("defuses names and places", () => {
    const out = run("", { kind: "saveStore", name: "[[Evil]] `x`", place: { from: "", to: "[[a]] %% :: <script>" } });
    expect(out).not.toMatch(/\[\[|(?<!\\)`|%%|::|<script/);
    expect(out.split("\n")).toHaveLength(3);
  });
  it("does not touch headings inside code fences", () => {
    const t = "```\n## Lidl\n- Place: x\n```\n";
    const out = run(t, { kind: "saveStore", name: "Lidl", place: { from: "", to: "y" } });
    expect(out).toContain("```\n\n## Lidl\n- Place: y\n");
    expect(out.startsWith(t.slice(0, -4))).toBe(true);
  });
  it("sets a line only outside a fence inside the section", () => {
    const t = "## Lidl\n```\n- Place: fenced\n```\n";
    expect(saveIn(t, "Lidl", { place: "Real" })).toBe("## Lidl\n- Place: Real\n```\n- Place: fenced\n```\n");
  });
});

describe("price rows", () => {
  it("adds a row after the last row, in the note language", () => {
    const out = run(NOTE, { kind: "addPrice", fields: { ...base, item: "Brot", price: "2.5", seen: "" } }, "de");
    expect(out).toContain(
      "| Lidl | Milch |  | 1,09 € | 1 l |  |  | 26.11.2026 | receipt |\n| Lidl | Brot |  | 2.50 | 1 l |  |  |  | receipt |\n\nAfter",
    );
  });
  it("creates the table with headers of the device language when the note shows none", () => {
    const de = run("", { kind: "addPrice", fields: base }, "de");
    expect(de).toBe(
      "## Preise\n\n| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Lidl | Milch |  | 1,09 | 1 l |  |  | 2026-11-26 | Kassenbon |\n",
    );
    expect(parseStoresNote(de).prices[0].row?.price).toBe(1.09);
  });
  it("escapes pipes and backslashes before them, defuses text, app-only gets the suffix", () => {
    const out = run("", {
      kind: "addPrice",
      fields: {
        ...base,
        item: "A | B\n[[x]]",
        brand: "- Marke `c`",
        amount: "x\\|y\\",
        source: "flyer",
        appOnly: true,
      },
    });
    const row = lines(out).find((l) => l.startsWith("| Lidl"))!;
    expect(row).not.toMatch(/\[\[|(?<!\\)`/);
    expect(row).toContain("flyer (app)");
    expect(splitRow(row)).toHaveLength(9);
    const back = parseStoresNote(out).prices[0].fields;
    expect(back.item).toBe("A | B [​[x]​]");
    expect(back.amount).toBe("x\\|y\\");
    expect(back.brand).toBe("- Marke `c`");
    expect(back.appOnly).toBe(true);
  });
  it("splits like GFM: an odd run of backslashes before a pipe escapes it", () => {
    expect(splitRow("| a\\\\|b |")).toEqual(["a\\", "b"]);
    expect(splitRow("| a\\\\\\|b |")).toEqual(["a\\|b"]);
    expect(splitRow(joinRow(["a\\|b", "c\\"]))).toEqual(["a\\|b", "c\\"]);
  });
  it("edits only the changed cells of the right one of two identical rows", () => {
    const n = parseStoresNote(NOTE);
    const out = run(NOTE, {
      kind: "editPrice",
      raw: n.prices[1].raw,
      nth: 1,
      fields: { ...n.prices[1].fields, brand: "Milbona" },
    });
    const at = lines(NOTE).lastIndexOf(n.prices[1].raw);
    expect(lines(out)).toEqual(
      lines(NOTE).map((l, i) =>
        i === at ? "| Lidl | Milch | Milbona | 1,09 € | 1 l |  |  | 26.11.2026 | receipt |" : l,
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
  it("appends the columns a row needs when the table lacks them, rows stay as they were", () => {
    const t = "# Stores\n\n| Store | Item | Price |\n|---|---|---|\n| A | B | 1 |\n| A | C | 2\n";
    const out = run(t, {
      kind: "addPrice",
      fields: {
        ...base,
        store: "A",
        item: "Milch",
        from: "2026-12-01",
        until: "2026-12-06",
        seen: "",
        source: "",
        amount: "",
      },
    });
    expect(out).toBe(
      "# Stores\n\n| Store | Item | Price | From | Until |\n|---|---|---|---|---|\n| A | B | 1 |  |  |\n| A | C | 2 |  |  |\n| A | Milch | 1.09 | 2026-12-01 | 2026-12-06 |\n".replace(
        "|---|---|---|---|---|",
        "|---|---|---| --- | --- |",
      ),
    );
    const r = parseStoresNote(out).prices;
    expect(r[2].row).toMatchObject({ from: "2026-12-01", until: "2026-12-06" });
    expect(r[0].row?.from).toBeUndefined();
  });
  it("appends a column when an edit needs it", () => {
    const t = "| Store | Item | Price |\n|---|---|---|\n| A | B | 1 |\n";
    const n = parseStoresNote(t);
    const out = run(t, {
      kind: "editPrice",
      raw: n.prices[0].raw,
      nth: 0,
      fields: { ...n.prices[0].fields, brand: "X" },
    });
    expect(out).toBe("| Store | Item | Price | Brand |\n|---|---|---| --- |\n| A | B | 1 | X |\n");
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

describe("columns, rename and language, as the lines are", () => {
  it("adds a column at the width of the header: cells a user wrote beyond it move behind the new one", () => {
    const t = "| Store | Item | Price |\n|---|---|---|\n| A | B | 1 | my note |\n| C | D | 2 \\|\n";
    const n = parseStoresNote(t).prices[0];
    const out = run(t, { kind: "editPrice", raw: n.raw, nth: 0, fields: { ...n.fields, brand: "X" } });
    expect(lines(out)[0]).toBe("| Store | Item | Price | Brand |");
    expect(lines(out)[2]).toBe("| A | B | 1 | X | my note |");
    expect(lines(out)[3]).toBe("| C | D | 2 \\| |  |");
  });
  it("a row ending in an escaped pipe is not closed", () => {
    const t = "| Store | Item | Price |\n|---|---|---|\n| A | B | 2 \\|\n";
    const add = run(t, {
      kind: "addPrice",
      fields: { ...base, store: "A", item: "C", price: "1", brand: "X", amount: "", seen: "", source: "" },
    });
    expect(lines(add)[2]).toBe("| A | B | 2 \\| |  |");
    expect(splitRow(lines(add)[2])).toEqual(["A", "B", "2 |", ""]);
  });
  it("a rename changes only the text of the store cell, the rest of the row stays as it was", () => {
    const t = "| Store | Item | Price | Note |\n|---|---|---|---|\n|  Lidl|Milch |1,09 € |  my \\| note\n";
    const out = run(t, saveEdit("Lidl Süd", "Lidl"));
    expect(lines(out)[2]).toBe("| Lidl Süd |Milch |1,09 € |  my \\| note");
  });
  it("reads the language of the price book table only, not of code", () => {
    const t = "```\n| Laden | Preis | Artikel |\n|---|---|---|\n```\n\n## A\n- Place: x\n";
    expect(saveIn(t, "A", { km: 2 }, "de")).toContain("- Distance: 2 km");
    const real = "## A\n- Ort: x\n\n| Laden | Artikel | Preis |\n|---|---|---|\n| A | B | 1 |\n";
    expect(run(real, { kind: "addPrice", fields: { ...base, store: "A", seen: "", source: "" } }, "en")).toContain(
      "| A | Milch | 1,09 |",
    );
  });
});

function saveEdit(name: string, was: string): StoresEdit {
  return { kind: "saveStore", name, was };
}

describe("stores with fetched prices", () => {
  const FETCHED = `# Stores

## Aldi
- Place: Köln
- Chain: aldi-nord
- Market: 12 · Mitte
- Region: 15A-02-35
- Prices: [[Preise/Aldi]]
- Tip: my own tip

## Penny
- Chain: penny
- Prices: [[Preise/Penny]]
`;
  it("removes the lines of the plugin with the store and keeps text of the user", () => {
    const text = applyStoresEdit(FETCHED, { kind: "removeStore", name: "Aldi" }, "en");
    expect(text).toContain("## Aldi\n- Tip: my own tip");
    expect(text).not.toContain("Chain: aldi-nord");
    expect(text).not.toContain("Preise/Aldi");
    expect(text).toContain("- Prices: [[Preise/Penny]]");
    const gone = applyStoresEdit(FETCHED, { kind: "removeStore", name: "Penny" }, "en");
    expect(gone).not.toContain("Penny");
  });
  it("keeps free text under the labels of the plugin: removing, renaming and sections of prose", () => {
    const note = `# Stores

## Aldi
- Place: Köln
- Prices: rather dear
- Region: Tuscany
- Market: my favourite
- Chain: not sure

## Holiday
- Region: Tuscany
- Prices: [[Somewhere]]
`;
    expect(parseStoresNote(note).stores.map((s) => s.name)).toEqual(["Aldi"]);
    const renamed = applyStoresEdit(note, { kind: "saveStore", name: "Aldi 2", was: "Aldi" }, "en");
    expect(renamed).toContain("- Prices: rather dear");
    expect(renamed).not.toContain("Preise/Aldi 2");
    const removed = applyStoresEdit(note, { kind: "removeStore", name: "Aldi" }, "en");
    expect(removed).toContain("## Aldi\n");
    for (const kept of ["- Prices: rather dear", "- Region: Tuscany", "- Market: my favourite", "- Chain: not sure"])
      expect(removed).toContain(kept);
    expect(removed).not.toContain("- Place: Köln");
  });
  it("a rename leaves the lines of the beta as they are, the Prices link included (the notes are per chain now)", () => {
    const text = applyStoresEdit(FETCHED, { kind: "saveStore", name: "Penny Eigelstein", was: "Penny" }, "en");
    expect(text).toContain("## Penny Eigelstein\n- Chain: penny\n- Prices: [[Preise/Penny]]");
    expect(text).toContain("- Prices: [[Preise/Aldi]]");
  });
  it("leaves the Prices link when the name stays", () => {
    const text = applyStoresEdit(
      FETCHED,
      { kind: "saveStore", name: "Penny", was: "Penny", place: { from: "", to: "Bonn" } },
      "en",
    );
    expect(text).toContain("- Prices: [[Preise/Penny]]");
  });
  it("writes a product choice, and leaves the stores alone", () => {
    const text = applyStoresEdit(
      FETCHED,
      {
        kind: "choice",
        edit: { kind: "set", item: "Zwiebeln", store: "Aldi", product: "Speisezwiebeln", choice: "yes" },
      },
      "en",
    );
    expect(text.startsWith(FETCHED.trimEnd())).toBe(true);
    expect(text).toContain("| Zwiebeln | Aldi | Speisezwiebeln | yes |");
    expect(parseStoresNote(text).stores.map((s) => s.name)).toEqual(["Aldi", "Penny"]);
  });
});
