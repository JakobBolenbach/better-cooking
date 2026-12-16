// The store of an item chosen by hand (#659): a row of the product choices table with an empty product and the word "buy here" / "hier kaufen". Self-written data.
import { describe, expect, it } from "vitest";
import { editItemPin, parseItemPins, type PinEdit } from "../src/itemStorePins";
import { applyChoiceEdit, parseProductChoices } from "../src/productChoices";
import { applyStoresEdit, editStoresNote } from "../src/storesEdit";
import { parseStoresNote } from "../src/storesNote";

const set = (item: string, store: string): PinEdit => ({ kind: "set", item, store });
const write = (text: string, edit: PinEdit, lang: "en" | "de" = "en") => editItemPin(text, edit, lang).text;
const NOTE = "# Stores\n\n## Lidl\n- Place: Berlin\n\n## Aldi\n- Distance: 3 km\n";
const TABLE = "| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n";

describe("writing a pin", () => {
  it("creates the section with its table in the language of the note, or of the device for a note without one", () => {
    expect(write("# Stores\n", set("Milk", "Lidl"))).toBe(
      `# Stores\n\n## Product choices\n\n${TABLE}| Milk | Lidl |  | buy here |\n`,
    );
    expect(write("", set("Milch", "Lidl"), "de")).toBe(
      "## Produktwahl\n\n| Artikel | Laden | Produkt | Wahl |\n| --- | --- | --- | --- |\n| Milch | Lidl |  | hier kaufen |\n",
    );
    const de = "# Läden\n\n## Preise\n\n| Laden | Artikel | Preis |\n| --- | --- | --- |\n| Lidl | Milch | 1,09 |\n";
    expect(write(de, set("Milch", "Lidl"), "en")).toContain("| Milch | Lidl |  | hier kaufen |");
  });

  it("keeps every other line byte for byte and puts the row below the table, next to product choices", () => {
    const withChoice = applyChoiceEdit(
      NOTE,
      { kind: "set", item: "Onions", store: "Lidl", product: "Big onions", choice: "yes" },
      "en",
    );
    const once = write(withChoice, set("Milk", "Aldi"));
    expect(once.startsWith(withChoice.trimEnd())).toBe(true);
    expect(parseItemPins(once)).toEqual([{ item: "Milk", store: "Aldi" }]);
    expect(parseProductChoices(once).map((c) => c.item)).toEqual(["Onions"]);
  });

  it("holds one row per item: a new store replaces the old row, the same store writes nothing", () => {
    const a = write(NOTE, set("Milk", "Lidl"));
    const b = write(a, set("Milk", "Aldi"));
    expect(parseItemPins(b)).toEqual([{ item: "Milk", store: "Aldi" }]);
    expect(b.match(/buy here/g)).toHaveLength(1);
    expect(editItemPin(b, set("milk", "ALDI"), "en").reason).toBe("noop");
    // a second item does not touch the first
    expect(parseItemPins(write(b, set("Flour", "Lidl")))).toEqual([
      { item: "Milk", store: "Aldi" },
      { item: "Flour", store: "Lidl" },
    ]);
  });

  it("removes the row only while it still names the store the page saw", () => {
    const a = write(NOTE, set("Milk", "Lidl"));
    expect(editItemPin(a, { kind: "remove", item: "Milk", store: "Aldi" }, "en").reason).toBe("noop");
    expect(parseItemPins(a)).toHaveLength(1);
    expect(parseItemPins(write(a, { kind: "remove", item: "milk", store: "lidl" }))).toEqual([]);
  });

  it("collapses duplicates a sync merge left, and reads the later one", () => {
    const dup = `# Stores\n\n## Product choices\n\n${TABLE}| Milk | Lidl |  | buy here |\n| Milk | Aldi |  | hier kaufen |\n`;
    expect(parseItemPins(dup)).toEqual([{ item: "Milk", store: "Aldi" }]);
    const fixed = write(dup, set("Milk", "Lidl"));
    expect(fixed.match(/Milk/g)).toHaveLength(1);
  });

  it("refuses an item or store that cannot be read, and leaves a table of another shape in the section alone", () => {
    expect(editItemPin(NOTE, set("  ", "Lidl"), "en").reason).toBe("noop");
    expect(editItemPin(NOTE, set("Milk", " "), "en").reason).toBe("noop");
    const other = "# Stores\n\n## Product choices\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n";
    expect(editItemPin(other, set("Milk", "Lidl"), "en").text).toBe(other);
  });

  it("defuses typed text and escapes pipes", () => {
    const out = write("# Stores\n", set("Milk | 2 %", "Lidl"));
    expect(out).toContain("Milk \\| 2 %");
    expect(parseItemPins(out)).toHaveLength(1);
  });
});

describe("a pin row next to the product choices", () => {
  const note = `# Stores\n\n## Product choices\n\n${TABLE}| Onions | Lidl | Big onions | yes |\n| Milk | Lidl |  | buy here |\n`;
  it("is no product choice, and a product choice is no pin", () => {
    expect(parseProductChoices(note).map((c) => c.item)).toEqual(["Onions"]);
    expect(parseItemPins(note)).toEqual([{ item: "Milk", store: "Lidl" }]);
  });
  it("is not touched by clearing the AI choices or by removing a product choice", () => {
    const ai = applyChoiceEdit(
      note,
      { kind: "set", item: "Rice", store: "Lidl", product: "Basmati", choice: "ai-yes" },
      "en",
    );
    const cleared = applyChoiceEdit(ai, { kind: "clearAi" }, "en");
    expect(parseItemPins(cleared)).toHaveLength(1);
    const removed = applyChoiceEdit(
      note,
      { kind: "remove", item: "Onions", store: "Lidl", product: "Big onions" },
      "en",
    );
    expect(parseItemPins(removed)).toHaveLength(1);
  });
  it("is no store, and is written through the page's edit", () => {
    const out = applyStoresEdit(NOTE, { kind: "pin", edit: set("Milk", "Lidl") }, "en");
    expect(parseItemPins(out)).toHaveLength(1);
    expect(parseStoresNote(out).stores.map((s) => s.name)).toEqual(["Lidl", "Aldi"]);
    expect(editStoresNote(out, { kind: "pin", edit: set("Milk", "Lidl") }, "en").reason).toBe("noop");
  });
  it("follows a renamed store and goes with a removed one", () => {
    const text = applyStoresEdit(NOTE, { kind: "pin", edit: set("Milk", "Lidl") }, "en");
    const renamed = applyStoresEdit(text, { kind: "saveStore", name: "Lidl Nord", was: "Lidl" }, "en");
    expect(parseItemPins(renamed)).toEqual([{ item: "Milk", store: "Lidl Nord" }]);
    const gone = applyStoresEdit(text, { kind: "removeStore", name: "Lidl" }, "en");
    expect(parseItemPins(gone)).toEqual([]);
  });
});

describe("a store written as a branch or stop name (#659)", () => {
  const BRANCHES =
    "# Stores\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Aldi Nord | Aldi Markt | | | | yes |\n";
  const hand = `${BRANCHES}\n## Product choices\n\n${TABLE}| Milk | Aldi Markt |  | buy here |\n`;
  it("'As the plan' removes a row whose store cell is the branch name, though the page names the chain", () => {
    expect(parseItemPins(hand)).toEqual([{ item: "Milk", store: "Aldi Markt" }]);
    const out = editItemPin(hand, { kind: "remove", item: "Milk", store: "Aldi Nord" }, "en");
    expect(out.reason).toBe("written");
    expect(parseItemPins(out.text)).toEqual([]);
  });
  it("still names the store the page saw: another store does not remove it", () => {
    expect(editItemPin(hand, { kind: "remove", item: "Milk", store: "Lidl" }, "en").reason).toBe("noop");
  });
  it("choosing the chain again writes nothing, the branch name being the same store", () => {
    expect(editItemPin(hand, { kind: "set", item: "Milk", store: "Aldi Nord" }, "en").reason).toBe("noop");
  });
});
