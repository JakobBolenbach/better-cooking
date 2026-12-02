// Changing the Use cell of one stop row (#322, ADR 0012 D4): only that cell changes, the rest of the note stays byte for byte.
import { describe, expect, it } from "vitest";
import { readStops } from "../src/stops";
import { editStoresNote } from "../src/storesEdit";

const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const NOTE = [
  "---",
  "radius: 10",
  "---",
  "# Stores",
  "",
  "## Lidl",
  "- Place: Berlin",
  "",
  "## Branches",
  "",
  `${HEAD}|  Penny |  Penny A | Weg 1 | 52.53000, 13.41000 |1111| auto |`,
  "| Penny | Penny B | Weg 2 | 52.54000, 13.42000 | 2222 | auto |",
  "| Penny | Penny B | Weg 2 | 52.54000, 13.42000 | 2222 | auto |",
  "| Aldi Nord | Aldi Nord | | | | ja | mine |",
  "",
  "## Prices",
  "",
  "| Store | Item | Price |",
  "| --- | --- | --- |",
  "| Lidl | Milch | 1,19 |",
  "",
].join("\n");

const use = (text: string, index: number, to: "auto" | "yes" | "no", lang: "de" | "en" = "en") => {
  const row = readStops(text).rows[index];
  return editStoresNote(text, { kind: "stopUse", raw: row.raw, nth: row.nth, use: to }, lang);
};

describe("toggle of Use", () => {
  it("changes only that cell, everything else stays byte for byte", () => {
    const r = use(NOTE, 0, "yes");
    expect(r.reason).toBe("written");
    const was = NOTE.split("\n");
    const now = r.text.split("\n");
    expect(now).toHaveLength(was.length);
    const diff = now.map((l, i) => [l, was[i]]).filter(([a, b]) => a !== b);
    expect(diff).toEqual(
      [["|  Penny |  Penny A | Weg 1 | 52.53000, 13.41000 |1111| yes |", was[12]]].map(([a, b]) => [a, b]),
    );
    expect(readStops(r.text).rows[0].stop).toMatchObject({ use: "yes", id: "1111", name: "Penny A", address: "Weg 1" });
  });
  it("finds the second of two identical rows by its number", () => {
    const r = use(NOTE, 2, "no");
    const rows = readStops(r.text).rows;
    expect(rows.map((x) => x.stop.use)).toEqual(["auto", "auto", "no", "yes"]);
  });
  it("writes the word of the note language, and the other cells of the row keep their text", () => {
    const de = NOTE.replace("| Store | Item | Price |", "| Laden | Artikel | Preis |");
    const r = use(de, 1, "yes", "en");
    expect(r.text).toContain("| Penny | Penny B | Weg 2 | 52.54000, 13.42000 | 2222 | ja |");
    expect(r.text.match(/\| ja \|/g)).toHaveLength(2);
    expect(use(de, 1, "no", "en").text).toContain("| nein |");
  });
  it("keeps cells beyond the header", () => {
    const r = use(NOTE, 3, "no");
    expect(r.text).toContain("| Aldi Nord | Aldi Nord | | | | no | mine |");
  });
  it("does nothing when the cell already says it", () => {
    expect(use(NOTE, 3, "yes").reason).toBe("noop");
    expect(use(NOTE, 0, "auto").text).toBe(NOTE);
  });
  it("does nothing and says so when the row changed in the meantime", () => {
    const row = readStops(NOTE).rows[0];
    const moved = NOTE.replace("Penny A", "Penny A2");
    const r = editStoresNote(moved, { kind: "stopUse", raw: row.raw, nth: row.nth, use: "yes" }, "en");
    expect(r.reason).toBe("notFound");
    expect(r.text).toBe(moved);
  });
  it("does nothing without a stops table", () => {
    const r = editStoresNote("# Stores\n\n## Lidl\n", { kind: "stopUse", raw: "| a |", nth: 0, use: "yes" }, "en");
    expect(r.reason).toBe("notFound");
  });
  it("does nothing for a table without a Use column", () => {
    const text = "## Branches\n\n| Store | Id |\n| - | - |\n| A | 1234 |\n";
    const r = editStoresNote(text, { kind: "stopUse", raw: "| A | 1234 |", nth: 0, use: "yes" }, "en");
    expect(r.reason).toBe("notFound");
    expect(r.text).toBe(text);
  });
  it("the stops section is no store and its name cannot be given to one", () => {
    expect(editStoresNote("# Stores\n", { kind: "saveStore", name: "Filialen" }, "de").reason).toBe("noop");
    expect(editStoresNote("# Stores\n", { kind: "saveStore", name: "Branches" }, "en").reason).toBe("noop");
    expect(editStoresNote("# Stores\n", { kind: "addFoundStore", name: "Filialen", chain: "penny" }, "de").reason).toBe(
      "noop",
    );
  });
});

describe("add a chain stop (Add chain anyway, ADR 0012 D5)", () => {
  const add = (text: string, chain: string, lang: "de" | "en" = "en") =>
    editStoresNote(text, { kind: "addChainStop", chain }, lang);
  it("appends a row without position, Use yes, and changes nothing else", () => {
    const r = add(NOTE, "Aldi Süd");
    expect(r.reason).toBe("written");
    const was = NOTE.split("\n");
    const now = r.text.split("\n");
    expect(now.length).toBe(was.length + 1);
    expect(readStops(r.text).rows.at(-1)?.stop).toMatchObject({
      chain: "Aldi Süd",
      chainId: "aldi-sued",
      use: "yes",
      name: "Aldi Süd",
    });
    expect(readStops(r.text).rows.at(-1)?.stop.id).toBeUndefined();
    expect(now.filter((l) => !l.includes("| Aldi Süd |"))).toEqual(was);
  });
  it("creates the section and table in the note's language when there is none", () => {
    const r = add("# Läden\n", "Penny", "de");
    expect(r.text).toContain("## Filialen");
    expect(r.text).toContain("| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |");
    expect(r.text).toContain("| Penny | Penny |  |  |  | ja |");
  });
  it("says clash when the chain is there as a row without position, and does not write", () => {
    const once = add(NOTE, "Aldi Süd");
    const again = add(once.text, "aldi-sued");
    expect(again.reason).toBe("clash");
    expect(again.text).toBe(once.text);
  });
  it("adds a chain that has stops with a position (a row without one is a different row)", () => {
    expect(add(NOTE, "Penny").reason).toBe("written");
  });
  it("does nothing for a name that is no built chain", () => {
    expect(add(NOTE, "Bakery").reason).toBe("noop");
  });
});
