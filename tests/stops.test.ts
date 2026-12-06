// Reading the stops table of the Stores note (#322, ADR 0012 D4): headings, columns, row kinds, validation of untrusted cells.
import { describe, expect, it } from "vitest";
import { chainIdOf, handId, idValid, readStops, stopKind } from "../src/stops";
import { applyStopsMerge } from "../src/stopsWrite";
import { mergeStops } from "../src/stopsMerge";
import { linesOf } from "../src/noteSections";
import { parseStoresNote } from "../src/storesNote";

const EN = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |";
const DE = "| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |\n| --- | --- | --- | --- | --- | --- |";
const note = (head: string, ...rows: string[]) => `# Stores\n\n## Branches\n\n${head}\n${rows.join("\n")}\n`;

describe("table and headings", () => {
  it("reads the English section, the German section and mixed headers", () => {
    const row = "| Penny | Penny Mitte | Hauptstr. 1, 10115 Berlin | 52.52000, 13.40500 | 1234 | auto |";
    for (const text of [
      note(EN, row),
      note(DE, row).replace("## Branches", "## Filialen"),
      note(DE, row).replace("## Branches", "## Branches"),
    ]) {
      const r = readStops(text);
      expect(r.present).toBe(true);
      expect(r.invalid).toEqual([]);
      expect(r.rows).toHaveLength(1);
      expect(r.rows[0].stop).toEqual({
        chain: "Penny",
        chainId: "penny",
        name: "Penny Mitte",
        address: "Hauptstr. 1, 10115 Berlin",
        lat: 52.52,
        lng: 13.405,
        id: "1234",
        use: "auto",
      });
    }
  });
  it("is not there without a section or a table, and a store list is no stops table", () => {
    expect(readStops("# Stores\n\n## Lidl\n- Place: Berlin\n")).toEqual({ rows: [], invalid: [], present: false });
    expect(readStops("# Stores\n\n## Branches\n\nnotes only\n").present).toBe(false);
    expect(readStops("## Branches\n\n| Store | Item | Price |\n| --- | --- | --- |\n| a | b | 1 |\n").present).toBe(
      false,
    );
  });
  it("ignores a table in code and a table in another section", () => {
    expect(readStops(`## Branches\n\n\`\`\`\n${EN}\n| a | b | | | | ja |\n\`\`\`\n`).present).toBe(false);
    expect(readStops(`## Other\n\n${EN}\n| a | b | | | | ja |\n`).present).toBe(false);
  });
  it("is never read as a store", () => {
    const text = note(EN, "| Penny | Penny Mitte | | | | auto |");
    expect(parseStoresNote(text).stores).toEqual([]);
    expect(parseStoresNote(text.replace("Branches", "Filialen")).stores).toEqual([]);
  });
  it("finds columns by header, in any order, and needs only Store and Use", () => {
    const r = readStops("## Filialen\n\n| Nutzen | Filiale | Id |\n| - | - | - |\n| ja | Lidl A | DE12345 |\n");
    expect(r.rows[0].stop).toMatchObject({ name: "Lidl A", id: "DE12345", use: "yes", chain: "" });
  });
});

describe("row kinds", () => {
  it("(a) no coordinates and no id, (b) an id without coordinates, (c) coordinates and an id", () => {
    const r = readStops(
      note(
        EN,
        "| Aldi Nord | Aldi Nord | | | | auto |",
        "| Penny | Penny Süd | | | 4711 | yes |",
        "| Kaufland | Kaufland Ost | | 52.50000, 13.40000 | DE123 | no |",
      ),
    );
    expect(r.rows.map((x) => stopKind(x.stop))).toEqual(["a", "b", "c"]);
    expect(r.invalid).toEqual([]);
    expect(r.rows[0].stop.id).toBeUndefined();
    expect(r.rows[1].stop.lat).toBeUndefined();
  });
  it("derives a hand id from coordinates without an id, the same one for the same position", () => {
    const r = readStops(note(EN, "| | Kiosk | | 52.50000, 13.40000 | | yes |", "| | Kiosk 2 | | 52.5, 13.4 | | yes |"));
    expect(r.rows[0].stop.id).toBe(handId({ lat: 52.5, lng: 13.4 }));
    expect(r.rows[1].stop.id).toBe(r.rows[0].stop.id);
    expect(r.rows[0].stop.id).toMatch(/^hand:[0-9a-f]{8}$/);
    expect(handId({ address: "Hauptstr. 1  Berlin" })).toBe(handId({ address: "hauptstr. 1 berlin" }));
  });
  it("takes a missing Use as auto and skips an empty row", () => {
    const r = readStops(note(EN, "| Penny | P | | | 1234 | |", "| | | | | | |"));
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].stop.use).toBe("auto");
    expect(r.invalid).toEqual([]);
  });
});

describe("Use values", () => {
  it("reads ja, nein, auto and yes, no, auto in both note languages", () => {
    const words = ["ja", "nein", "auto", "yes", "no", "AUTO", " Ja "];
    const r = readStops(note(EN, ...words.map((w, i) => `| | S${i} | | | | ${w} |`)));
    expect(r.rows.map((x) => x.stop.use)).toEqual(["yes", "no", "auto", "yes", "no", "auto", "yes"]);
  });
  it("rejects an unknown value and reports the row and the column", () => {
    const r = readStops(note(EN, "| | ok | | | | ja |", "| | bad | | | | maybe |"));
    expect(r.rows).toHaveLength(1);
    expect(r.invalid).toEqual([{ index: 2, raw: "| | bad | | | | maybe |", columns: ["use"] }]);
  });
});

describe("hostile cells", () => {
  const invalid = (row: string) => readStops(note(EN, row)).invalid.map((i) => i.columns);
  it("rejects coordinates that are no numbers or lie outside Germany", () => {
    for (const c of [
      "NaN, 13",
      "52.5, Infinity",
      "1e999, 1",
      "48.85, 2.35",
      "52.5",
      "abc",
      "0, 0",
      "-52.5, 13.4",
      "52.5, 99",
    ])
      expect(invalid(`| | S | | ${c} | | ja |`)).toEqual([["coordinates"]]);
  });
  it("rejects an id with a path, an address, another host or a wrong shape for its chain", () => {
    for (const id of [
      "../../etc",
      "https://evil.example/x",
      "12 Main St, Berlin",
      "a\\|b",
      "x".repeat(70),
      "osm:rel/1",
      "hand:xyz",
    ])
      expect(invalid(`| Penny | S | | | ${id} | ja |`)).toEqual([["id"]]);
    expect(invalid("| Kaufland | S | | | 1234 | ja |")).toEqual([["id"]]);
    expect(invalid("| Lidl | S | | | DE123 | ja |")).toEqual([["id"]]);
    expect(invalid("| Globus | S | | | rie/../x | ja |")).toEqual([["id"]]);
  });
  it("reports every failing column of a row", () => {
    expect(invalid("| Kaufland | S | | 1, 1 | 1234 | x |")).toEqual([["coordinates", "id", "use"]]);
  });
  it("accepts ids of their chain and osm and hand ids for any chain", () => {
    expect(idValid("DE1234", "kaufland")).toBe(true);
    expect(idValid("DE12345", "lidl")).toBe(true);
    expect(idValid("rie/bochum", "globus")).toBe(true);
    expect(idValid("osm:node/123", "aldi-sued")).toBe(true);
    expect(idValid("osm:way/123", "kaufland")).toBe(true);
    expect(idValid("hand:0123abcd", "penny")).toBe(true);
    expect(idValid("77-a", undefined)).toBe(true);
  });
  it("takes a Fristo id (uid, a slash and the slug of the market page) and nothing that could be a path", () => {
    expect(idValid("9001/beispielhausen-musterweg-2", "fristo")).toBe(true);
    expect(idValid("9001/../x", "fristo")).toBe(false);
    expect(idValid("9001", "fristo")).toBe(false);
    expect(idValid("9001/a/b", "fristo")).toBe(false);
    expect(idValid("x/abc", "fristo")).toBe(false);
  });
  it("takes an EDEKA id of four to eight digits, the parser's own pattern, and nothing that could be a path", () => {
    for (const id of ["700101", "012345", "96229", "12345678"]) expect(idValid(id, "edeka")).toBe(true);
    for (const id of ["123", "123456789", "40257x", "4025/74", "../700101", "700101/"])
      expect(idValid(id, "edeka")).toBe(false);
  });
  it("takes a REWE id of four to ten digits, the parser's own pattern, and nothing that could be a path", () => {
    for (const id of ["4300101", "1931630", "1234", "1234567890"]) expect(idValid(id, "rewe")).toBe(true);
    for (const id of ["123", "12345678901", "43001x1", "4300/101", "../4300101", "4300101/"])
      expect(idValid(id, "rewe")).toBe(false);
  });
  it("takes a Penny id of digits only, the parser's own pattern", () => {
    expect(idValid("1234", "penny")).toBe(true);
    expect(idValid("12ab", "penny")).toBe(false);
    expect(idValid("1".repeat(11), "penny")).toBe(false);
  });
  it("survives chain texts that are names of Object members (no crash, the row is just a row)", () => {
    for (const chain of ["constructor", "Constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(idValid("123", chainIdOf(chain))).toBe(true);
      expect(idValid("DE1234", chainIdOf(chain))).toBe(true);
      const r = readStops(note(EN, `| ${chain} | X | | | 123 | auto |`));
      expect(r.invalid).toEqual([]);
      expect(r.rows[0].stop.id).toBe("123");
    }
  });
  it("keeps hostile text as plain text and cuts it", () => {
    const r = readStops(
      note(EN, `| Penny‮ | # x \\| [[y]] \`c\`${"z".repeat(300)} | ${"a".repeat(400)} | | 1234 | auto |`),
    );
    const s = r.rows[0].stop;
    expect(s.chain).toBe("Penny");
    expect(s.name.length).toBeLessThanOrEqual(80);
    expect(s.address.length).toBeLessThanOrEqual(160);
    expect(s.name.startsWith("# x | [[y]] `c`")).toBe(true);
  });
  it("a row with extra cells or fewer cells is read by its header", () => {
    const r = readStops(note(EN, "| Penny | S | A | 52.5, 13.4 | 1234 | ja | extra | more |", "| Penny | T |"));
    expect(r.rows[0].stop.use).toBe("yes");
    expect(r.rows[1].stop).toMatchObject({ name: "T", use: "auto" });
  });
});

describe("round trip", () => {
  it("what is written reads back the same, including hostile text, in both languages", () => {
    const found = [
      {
        chain: "Penny",
        name: "Penny | # [[x]] `y` ::z <b>",
        address: "- Hauptstr. 1\\",
        lat: 52.52,
        lng: 13.4,
        id: "1234",
      },
      { chain: "Kaufland", name: "Kaufland Ost", address: "Weg 2", lat: 52.53, lng: 13.41, id: "DE1234" },
    ];
    for (const lang of ["en", "de"] as const) {
      const lines = linesOf("# Stores\n");
      applyStopsMerge(lines, mergeStops([], { found, radius: 30, searched: ["Penny", "Kaufland"], written: [] }), lang);
      const text = lines.join("\n");
      const first = readStops(text);
      expect(first.invalid).toEqual([]);
      expect(first.rows).toHaveLength(2);
      // writing the read stops again changes nothing
      const lines2 = linesOf("# Stores\n");
      applyStopsMerge(
        lines2,
        {
          rows: first.rows.map((r) => ({ stop: r.stop, changed: false, outside: false })),
          removed: [],
          written: [],
          counts: mergeStops([], { found: [], radius: 1, searched: [], written: [] }).counts,
        },
        lang,
      );
      expect(lines2.join("\n")).toBe(text);
      expect(readStops(lines2.join("\n")).rows.map((r) => r.stop)).toEqual(first.rows.map((r) => r.stop));
    }
  });
});
