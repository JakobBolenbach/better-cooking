// The merge of a search result into the stops table (#322, ADR 0012 D4): the rules, one test each, with fictional stores around a big city.
import { describe, expect, it } from "vitest";
import { readStops, type StopRow } from "../src/stops";
import { mergeStops, searchShaped, type FoundStop } from "../src/stopsMerge";
import { mergeStopsText } from "../src/stopsWrite";

const HOME = { lat: 52.52, lng: 13.405 };
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const table = (...rows: string[]) => `# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n`;
const rowsOf = (...rows: string[]): StopRow[] => readStops(table(...rows)).rows;
const penny = (id: string, lat = 52.53, lng = 13.41, name = `Penny ${id}`): FoundStop => ({
  chain: "Penny",
  name,
  address: `Weg ${id}`,
  lat,
  lng,
  id,
});
const input = { home: HOME, radius: 15, searched: ["Penny", "Kaufland", "Aldi Süd"], written: [] as string[] };
const withIds = (t: string, ids: string[]) =>
  `---\nstops-search:\n${ids.map((i) => `  - "${i}"`).join("\n")}\n---\n${t}`;
const WROTE = ["penny|1111", "osm:node/42", "kaufland|DE1234"];

describe("new stores", () => {
  it("are added with auto", () => {
    const r = mergeStops([], { ...input, found: [penny("1111"), penny("2222")] });
    expect(r.rows.map((x) => [x.stop.id, x.stop.use, x.from])).toEqual([
      ["1111", "auto", undefined],
      ["2222", "auto", undefined],
    ]);
    expect(r.counts).toMatchObject({ added: 2, filled: 0, removed: 0, outside: 0, dropped: 0, ignored: 0 });
  });
  it("are not added twice when the search lists a store twice", () => {
    expect(mergeStops([], { ...input, found: [penny("1111"), penny("1111")] }).counts.added).toBe(1);
  });
  it("outside the radius are ignored and counted", () => {
    const far = penny("9999", 53.55, 10.0);
    const r = mergeStops([], { ...input, found: [penny("1111"), far] });
    expect(r.rows).toHaveLength(1);
    expect(r.counts.ignored).toBe(1);
  });
  it("are checked: coordinates outside Germany, no id, hand id, a bad id for the chain are dropped and counted", () => {
    const bad: FoundStop[] = [
      penny("3333", 48.85, 2.35),
      penny("4444", NaN, 13.4),
      { ...penny("5555"), id: "" },
      { ...penny("5555"), id: "hand:0123abcd" },
      { ...penny("5555"), id: "../x" },
      { ...penny("DE1"), chain: "Kaufland", id: "1234" },
    ];
    const r = mergeStops([], { ...input, found: bad });
    expect(r.rows).toEqual([]);
    expect(r.counts.dropped).toBe(6);
  });
  it("have their text cleaned: tags, control characters and length", () => {
    const f = penny("1111", 52.53, 13.41, `<script>x()</script>Penny\u0007 ${"n".repeat(300)}`);
    const s = mergeStops([], { ...input, found: [{ ...f, address: `<b>Weg</b>\n2‮` }] }).rows[0].stop;
    expect(s.name.startsWith("x() Penny n")).toBe(true);
    expect(s.name.length).toBeLessThanOrEqual(80);
    expect(s.address).toBe("Weg 2");
  });
});

describe("rows of the table", () => {
  it("keep Use and hand edits when the search finds them again", () => {
    const ex = rowsOf("| Penny | Mein Penny | Zuhause | 52.53000, 13.41000 | 1111 | yes |");
    const r = mergeStops(ex, { ...input, found: [penny("1111", 52.531, 13.411, "Anders")] });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].stop).toEqual(ex[0].stop);
    expect(r.rows[0].changed).toBe(false);
    expect(r.counts).toMatchObject({ added: 0, filled: 0, removed: 0 });
  });
  it("without coordinates are never removed, whatever their Use, and a search never matches them by name", () => {
    const ex = rowsOf(
      "| Aldi Nord | Aldi Nord | | | | auto |",
      "| Penny | Penny 1111 | | | 7777 | auto |",
      "| Lidl | Lidl X | | | | no |",
    );
    const r = mergeStops(ex, { ...input, found: [penny("1111", 52.53, 13.41, "Aldi Nord")] });
    expect(r.removed).toEqual([]);
    expect(r.rows.filter((x) => x.from)).toHaveLength(3);
    // the found store has another id than the Penny row without coordinates: it is a new row, the name does not match
    expect(r.counts.added).toBe(1);
  });
  it("with the same id fill in only coordinates and address, nothing else", () => {
    const ex = rowsOf("| Penny | Meiner | | | 1111 | yes |");
    const r = mergeStops(ex, { ...input, found: [penny("1111", 52.53, 13.41, "Fremder Name")] });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].stop).toEqual({ ...ex[0].stop, lat: 52.53, lng: 13.41, address: "Weg 1111" });
    expect(r.rows[0].changed).toBe(true);
    expect(r.counts).toMatchObject({ filled: 1, added: 0, removed: 0 });
  });
  it("with the same id keep an address that is there and fill only the empty one", () => {
    const ex = rowsOf("| Penny | A | Eigene Adresse | | 1111 | auto |");
    const s = mergeStops(ex, { ...input, found: [penny("1111")] }).rows[0].stop;
    expect(s.address).toBe("Eigene Adresse");
    expect(s.lat).toBe(52.53);
    const ex2 = rowsOf("| Penny | A | | 52.53000, 13.41000 | 1111 | auto |");
    const t = mergeStops(ex2, { ...input, found: [penny("1111", 52.6, 13.5)] }).rows[0].stop;
    expect([t.lat, t.lng, t.address]).toEqual([52.53, 13.41, "Weg 1111"]);
  });
  it("of a migrated row fill in even when the store lies outside the radius, and mark the row", () => {
    const ex = rowsOf("| Penny | Weit | | | 1111 | yes |");
    const r = mergeStops(ex, { ...input, radius: 5, found: [penny("1111", 52.7, 13.7)] });
    expect(r.rows[0].stop.lat).toBe(52.7);
    expect(r.rows[0].outside).toBe(true);
    expect(r.counts).toMatchObject({ filled: 1, outside: 1 });
  });
  it("an auto row without coordinates is filled only inside the radius, so two equal searches keep it", () => {
    const ex = rowsOf("| Penny | Hand | | | 1111 | auto |");
    const far = { ...input, radius: 5, found: [penny("1111", 52.7, 13.7)] };
    const r = mergeStops(ex, far);
    expect(r.rows[0].stop.lat).toBeUndefined();
    expect(r.counts).toMatchObject({ filled: 0, removed: 0 });
    const near = { ...input, found: [penny("1111")] };
    const once = mergeStops(ex, near);
    expect(once.rows[0].stop.lat).toBe(52.53);
    expect(
      mergeStops(rowsOf("| Penny | Hand | Weg 1111 | 52.53000, 13.41000 | 1111 | auto |"), near).counts.removed,
    ).toBe(0);
  });
  it("the same id of two chains is two stores", () => {
    const ex = rowsOf("| Penny | P | | | 1234 | yes |");
    const r = mergeStops(ex, { ...input, found: [{ ...penny("1234"), chain: "Aldi Nord" }] });
    expect(r.counts.added).toBe(1);
    expect(r.rows[0].changed).toBe(false);
  });
});

describe("rows the search wrote", () => {
  const written = "| Penny | Penny 1111 | Weg | 52.53000, 13.41000 | 1111 | auto |";
  it("are removed when the search no longer finds them, and counted", () => {
    const ex = rowsOf(written);
    const r = mergeStops(ex, { ...input, written: WROTE, found: [penny("2222")] });
    expect(r.removed).toEqual(ex);
    expect(r.counts).toMatchObject({ removed: 1, added: 1 });
    expect(searchShaped(ex[0].stop)).toBe(true);
    expect(r.written).toEqual(["penny|2222"]);
  });
  it("go with a smaller radius, and an osm row too", () => {
    const ex = rowsOf(written, "| Aldi Süd | Aldi X | | 52.60000, 13.50000 | osm:node/42 | auto |");
    const r = mergeStops(ex, { ...input, written: WROTE, radius: 5, found: [penny("1111", 52.53, 13.41)] });
    expect(r.counts.removed).toBe(1);
    expect(r.removed[0].stop.id).toBe("osm:node/42");
    expect(r.rows.map((x) => x.stop.id)).toEqual(["1111"]);
  });
  it("are not removed when the search of their chain failed, and the result says so", () => {
    const r = mergeStops(rowsOf(written), { ...input, written: WROTE, found: [], failed: ["penny"] });
    expect(r.removed).toEqual([]);
    expect(r.counts.failed).toEqual(["penny"]);
    expect(r.rows).toHaveLength(1);
  });
  it("are not removed when their chain was not searched at all", () => {
    const ex = rowsOf(written, "| Kaufland | K | | 52.54000, 13.42000 | DE1234 | auto |");
    const r = mergeStops(ex, { ...input, written: WROTE, found: [], searched: ["Kaufland"] });
    expect(r.removed.map((x) => x.stop.id)).toEqual(["DE1234"]);
  });
  it("of a chain that is never searched keep their id and coordinates (REWE, a hand entry)", () => {
    const ex = rowsOf("| REWE | R | | 52.54000, 13.42000 | 4711 | auto |");
    const r = mergeStops(ex, { ...input, written: ["rewe|4711"], found: [penny("1111")] });
    expect(r.removed).toEqual([]);
    expect(r.rows.map((x) => x.stop.id)).toEqual(["4711", "1111"]);
  });
  it("are not the rows of the user: yes, no, a hand id, no coordinates", () => {
    for (const row of [
      "| Penny | P | | 52.53000, 13.41000 | 1111 | yes |",
      "| Penny | P | | 52.53000, 13.41000 | 1111 | no |",
      "| | Kiosk | | 52.53000, 13.41000 | | auto |",
      "| Penny | P | | | 1111 | auto |",
    ])
      expect(mergeStops(rowsOf(row), { ...input, written: WROTE, found: [] }).removed).toEqual([]);
  });
});

describe("a row the user made by hand stays the user's", () => {
  it("also after a search filled in its coordinates: a smaller radius or another place keeps it", () => {
    const hand = rowsOf("| Penny | Hand | | | 1111 | auto |");
    const filled = mergeStops(hand, { ...input, found: [penny("1111", 52.6, 13.5)] });
    expect(filled.rows[0].stop.lat).toBe(52.6);
    expect(filled.written).toEqual([]); // the fill never adds the id to the list
    const after = [
      { ...input, radius: 3, found: [] },
      { ...input, home: { lat: 48.14, lng: 11.58 }, found: [penny("2222", 48.15, 11.59)] },
    ];
    for (const next of after) {
      const again = mergeStops(rowsOf("| Penny | Hand | Weg 1111 | 52.60000, 13.50000 | 1111 | auto |"), {
        ...next,
        written: filled.written,
      });
      expect(again.removed).toEqual([]);
      expect(again.rows[0].stop.id).toBe("1111");
    }
  });
  it("is not claimed by a search that finds the same id later: the list stays without it", () => {
    const r = mergeStops(rowsOf("| Penny | Hand | | 52.53000, 13.41000 | 1111 | auto |"), {
      ...input,
      found: [penny("1111")],
    });
    expect(r.written).toEqual([]);
  });
  it("a row the search added stays in the list while it stays in the table, and leaves it when it is removed", () => {
    const first = mergeStops([], { ...input, found: [penny("1111"), penny("2222")] });
    expect(first.written).toEqual(["penny|1111", "penny|2222"]);
    const ex = rowsOf(
      "| Penny | A | | 52.53000, 13.41000 | 1111 | auto |",
      "| Penny | B | | 52.53000, 13.41000 | 2222 | auto |",
      "| Penny | Hand | | | 3333 | auto |",
    );
    const next = mergeStops(ex, { ...input, written: first.written, found: [penny("1111")] });
    expect(next.removed.map((x) => x.stop.id)).toEqual(["2222"]);
    expect(next.written).toEqual(["penny|1111"]);
  });
});

describe("yes and no rows outside the radius", () => {
  it("stay and are marked, auto rows with a hand id are not marked", () => {
    const ex = rowsOf(
      "| Penny | Nah | | 52.53000, 13.41000 | 1111 | yes |",
      "| Penny | Weit ja | | 53.55000, 10.00000 | 2222 | yes |",
      "| Penny | Weit nein | | 53.55000, 10.00000 | 3333 | no |",
      "| | Kiosk | | 53.55000, 10.00000 | | auto |",
      "| Penny | Ohne | | | 4444 | yes |",
    );
    const r = mergeStops(ex, { ...input, found: [] });
    expect(r.rows.map((x) => x.outside)).toEqual([false, true, true, false, false]);
    expect(r.counts.outside).toBe(2);
    expect(r.removed).toEqual([]);
  });
  it("are not marked without a place", () => {
    const r = mergeStops(rowsOf("| Penny | Weit | | 53.55000, 10.00000 | 2222 | yes |"), {
      radius: 5,
      found: [],
      searched: [],
      written: [],
    });
    expect(r.counts.outside).toBe(0);
  });
});

describe("written into the note", () => {
  const before = table(
    "| Penny | Mein | | | 1111 | yes |",
    "| Penny | Alt | | 52.54000, 13.42000 | 5555 | auto |",
    "| Penny | Weit | | 53.55000, 10.00000 | 6666 | no |",
    "| Penny | KEEP  ", // not a full row: stays as it is
  );
  it("changes only filled, removed and new rows, in one write", () => {
    const r = mergeStopsText(
      withIds(before, ["penny|5555"]),
      { ...input, found: [penny("1111"), penny("2222")] },
      "en",
    );
    expect(r.reason).toBe("written");
    const lines = r.text.split("\n");
    expect(lines.some((l) => l.startsWith("| Penny") && l.includes("5555"))).toBe(false); // removed
    expect(r.text).toContain("| Penny | Weit | | 53.55000, 10.00000 | 6666 | no |"); // byte for byte
    expect(r.text).toContain("| Penny | KEEP  \n");
    expect(r.text).toContain("| Penny | Mein | Weg 1111 | 52.53000, 13.41000 | 1111 | yes |");
    expect(r.text.endsWith("| Penny | Penny 2222 | Weg 2222 | 52.53000, 13.41000 | 2222 | auto |\n")).toBe(true);
    expect(r.result.counts).toMatchObject({ added: 1, filled: 1, removed: 1, outside: 1 });
    // a second search with the same result changes nothing
    const again = mergeStopsText(r.text, { ...input, found: [penny("1111"), penny("2222")] }, "en");
    expect(again.reason).toBe("noop");
    expect(again.text).toBe(r.text);
  });
  it("removes nothing without the front matter list: every auto row is then the user's", () => {
    const r = mergeStopsText(before, { ...input, found: [] }, "en");
    expect(r.result.counts.removed).toBe(0);
    expect(r.text).toContain("| 5555 | auto |");
  });
  it("creates the section and the table at the end of a note, in the language of the note", () => {
    const de = mergeStopsText("# Läden\n\n## Lidl\n- Ort: Berlin\n", { ...input, found: [penny("1111")] }, "en");
    expect(de.text).toContain("## Filialen\n\n| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |");
    expect(de.text.startsWith("# Läden\n\n## Lidl\n- Ort: Berlin\n\n## Filialen")).toBe(true);
    expect(readStops(de.text).rows).toHaveLength(1);
    const en = mergeStopsText("", { ...input, found: [penny("1111")] }, "en");
    expect(en.text).toContain("## Branches");
  });
  it("writes nothing for a search that finds and changes nothing, and creates no section", () => {
    const r = mergeStopsText("# Stores\n", { ...input, found: [] }, "en");
    expect(r.reason).toBe("noop");
    expect(r.text).toBe("# Stores\n");
  });
  it("leaves invalid rows alone, byte for byte", () => {
    const text = table(
      "| Penny | Kaputt | | 99, 99 | 1111 | ja |",
      "| Penny | Ok | | 52.53000, 13.41000 | 2222 | auto |",
    );
    const r = mergeStopsText(withIds(text, ["penny|2222"]), { ...input, found: [] }, "en");
    expect(r.text).toContain("| Penny | Kaputt | | 99, 99 | 1111 | ja |");
    expect(r.result.counts.removed).toBe(1);
    expect(readStops(r.text).invalid).toHaveLength(1);
  });
  it("adds the columns a table lacks when a row needs them, and keeps the other cells", () => {
    const text = "## Branches\n\n| Store | Use | Mine |\n| --- | --- | --- |\n| Hand shop | ja | note |\n";
    const r = mergeStopsText(text, { ...input, found: [penny("1111")] }, "en");
    const read = readStops(r.text);
    expect(read.rows.map((x) => x.stop.id)).toEqual([undefined, "1111"]);
    expect(r.text).toContain("| Hand shop | ja | note |");
    expect(r.text).toContain("| Chain |");
    expect(read.invalid).toEqual([]);
  });
  it("defuses hostile text last, so no line start or link survives", () => {
    const f = penny("1111", 52.53, 13.41, "# [[x]] `y` | ![[z]]");
    const r = mergeStopsText("# Stores\n", { ...input, found: [{ ...f, address: "> obsidian://open" }] }, "en");
    const row = r.text.split("\n").find((l) => l.includes("1111"))!;
    expect(row).not.toContain("[[");
    expect(row).toContain("\\# ");
    expect(row).toContain("\\|");
    expect(row).toContain("obsidian​:");
    expect(row).toContain("\\> ");
  });
});

describe("hostile chain and invalid rows", () => {
  it("a found store whose chain is named like an Object member is a store, not a crash", () => {
    const f = { ...penny("1111"), chain: "constructor" };
    const r = mergeStops([], { ...input, found: [f, { ...f, chain: "__proto__", id: "2222" }] });
    expect(r.counts).toMatchObject({ added: 2, dropped: 0 });
  });
  it("the id of an invalid row (another column failed) counts as known, no second row is added", () => {
    const read = readStops(table("| Penny | Kaputt | | 99, 99 | 1111 | auto |"));
    expect(read.invalid[0].key).toBe("penny|1111");
    const r = mergeStops(read.rows, { ...input, found: [penny("1111"), penny("2222")] }, read.invalid);
    expect(r.rows.map((x) => x.stop.id)).toEqual(["2222"]);
    expect(r.counts.added).toBe(1);
  });
  it("an invalid row with a bad id has no key (nothing to match)", () => {
    expect(readStops(table("| Penny | S | | | ../x | auto |")).invalid[0].key).toBeUndefined();
  });
  it("the text merge reads the invalid rows too", () => {
    const text = table("| Penny | Kaputt | | 99, 99 | 1111 | auto |");
    const r = mergeStopsText(text, { ...input, found: [penny("1111")] }, "en");
    expect(r.result.counts.added).toBe(0);
    expect(r.text).toBe(text);
  });
  it("adding a missing column appends only an empty cell to the other rows, their own cells stay", () => {
    const text =
      "## Branches\n\n| Store | Use | Mine |\n| --- | --- | --- |\n| Hand shop | ja | note |\n| Kaputt | maybe | x |\n";
    const r = mergeStopsText(text, { ...input, found: [penny("1111")] }, "en");
    const lines = r.text.split("\n");
    expect(lines.find((l) => l.startsWith("| Hand shop"))).toMatch(/^\| Hand shop \| ja \| note \|( *\|)+$/);
    expect(lines.find((l) => l.startsWith("| Kaputt"))).toMatch(/^\| Kaputt \| maybe \| x \|( *\|)+$/);
  });
});
