// The Stores note part of the migration (#327, ADR 0012 D15): which lines go, which stay, the rows that are written, German notes, code blocks.
import { describe, expect, it } from "vitest";
import { migrateStoresText } from "../src/migrateStores";
import { readStops } from "../src/stops";

describe("migrateStoresText", () => {
  it("does nothing to a note without a section of the beta, byte for byte", () => {
    const text =
      "# Stores\n\n## Corner shop\n- Place: Köln\n- Tip: card\n\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Corner shop | Milk | 1,09 |\n";
    const m = migrateStoresText(text, "en");
    expect(m.text).toBe(text);
    expect(m.added).toEqual([]);
    expect(m.sections).toEqual([]);
  });
  it("only the owned lines go; a Place, a Distance, a Tip and text of the user stay with the heading", () => {
    const text =
      "# Stores\n\n## Penny Köln\n- Place: Köln\n- Distance: 3 km\n- Chain: penny\n- Market: 100001 · Weg 1\n- Region: 3321\n- Next region: 3322\n- Prices: [[Preise/Penny Köln]]\n- Tip: card\nsome of my text\n";
    const m = migrateStoresText(text, "en");
    expect(m.text).toContain("## Penny Köln\n- Place: Köln\n- Distance: 3 km\n- Tip: card\nsome of my text\n");
    expect(m.text).not.toMatch(/- Chain|- Market|- Region|- Next region|- Prices/);
    expect(m.sections).toEqual([{ name: "Penny Köln", gone: false }]);
  });
  it("a line with the label of an owned line and other text is the user's and stays ('- Region: Tuscany')", () => {
    const text = "# Stores\n\n## Penny\n- Chain: penny\n- Region: Tuscany\n";
    const m = migrateStoresText(text, "en");
    expect(m.text).toContain("- Region: Tuscany");
  });
  it("writes the rows in the language of the note, with the old name in the Store column and the label as the address", () => {
    const text =
      "# Läden\n\n## Penny Köln\n- Kette: penny\n- Markt: 100001 · Penny, Weg 1, Köln\n- Preise: [[Preise/Penny Köln]]\n\n## Preise\n\n| Laden | Artikel | Preis |\n| --- | --- | --- |\n| Penny Köln | Milch | 1,09 |\n";
    const m = migrateStoresText(text, "de");
    expect(m.text).toContain("## Filialen");
    expect(m.text).toContain("| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |");
    expect(readStops(m.text).rows[0].stop).toMatchObject({
      chain: "Penny",
      name: "Penny Köln",
      address: "Penny, Weg 1, Köln",
      id: "100001",
      use: "yes",
    });
    expect(m.text).toContain("| Penny Köln | Milch | 1,09 |");
  });
  it("a market id that does not fit its chain makes a row without an id and Use auto (a guess never becomes a destination)", () => {
    const m = migrateStoresText("# Stores\n\n## Kaufland X\n- Chain: kaufland\n- Market: ../etc · x\n", "en");
    expect(m.added[0]).toMatchObject({ name: "Kaufland X", use: "auto" });
    expect(m.added[0].id).toBeUndefined();
  });
  it("sections in a code block are not touched", () => {
    const text = "# Stores\n\n```\n## Penny\n- Chain: penny\n```\n";
    expect(migrateStoresText(text, "en").text).toBe(text);
  });
  it("appends rows to the stops table that is there, keeping its rows", () => {
    const text =
      "# Stores\n\n## Penny Alt\n- Chain: penny\n- Market: 100001 · x\n\n## Branches\n\n| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n| Lidl | Lidl A | y | 50.9, 6.9 | DE12345 | auto |\n";
    const rows = readStops(migrateStoresText(text, "en").text).rows.map((r) => r.stop.name);
    expect(rows).toEqual(["Lidl A", "Penny Alt"]);
  });
  it("is idempotent", () => {
    const text =
      "# Stores\n\n## Penny Köln\n- Chain: penny\n- Market: 100001 · x\n\n## Aldi Nord\n- Chain: aldi-nord\n";
    const once = migrateStoresText(text, "en");
    const twice = migrateStoresText(once.text, "en");
    expect(twice.text).toBe(once.text);
    expect(twice.added).toEqual([]);
  });
  it("two sections of one chain and a section named like the stops heading are handled without losing a row", () => {
    const text = "# Stores\n\n## Aldi\n- Chain: aldi-nord\n\n## Aldi Nord Mitte\n- Chain: aldi-nord\n";
    const m = migrateStoresText(text, "en");
    expect(readStops(m.text).rows.map((r) => r.stop.name)).toEqual(["Aldi", "Aldi Nord Mitte"]);
  });
});
