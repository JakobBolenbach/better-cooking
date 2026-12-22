// The rows of earlier places that the Stores note does not need (#689, ADR 0012 D4, D8 amended 21.12.2026): which rows go, which stay, and that only an action of the user writes.
import { describe, expect, it } from "vitest";
import { stopGroups } from "../src/nearView";
import { readStops } from "../src/stops";
import { farRows } from "../src/storesPrune";
import { mergeStopsText, pruneFarText } from "../src/stopsWrite";

const HOME = { lat: 52.52, lng: 13.405 };
const PLACE = { coords: HOME, radius: 15 };
const NEAR = "52.53000, 13.41000";
const FAR = "53.55000, 10.00000";
const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
const FM =
  '---\nplace-coordinates: [52.52, 13.405]\nradius: 15\nstops-search:\n  - "penny|1111"\n  - "penny|2222"\n  - "penny|3333"\n---\n';
const note = (rows: string[], rest = "", fm = FM) =>
  `${fm}# Stores\n\n## Branches\n\n${HEAD}${rows.join("\n")}\n${rest}`;
const row = (id: string, at: string, use: string, name = `Penny ${id}`) =>
  `| Penny | ${name} | Weg | ${at} | ${id} | ${use} |`;
const ids = (text: string) => readStops(text).rows.map((r) => r.stop.id);
const goneIds = (text: string) => farRows(text, PLACE).map((r) => r.stop.id);

describe("rows that go", () => {
  it("an auto row outside the radius with nothing of the user", () => {
    expect(goneIds(note([row("1111", NEAR, "auto"), row("2222", FAR, "auto")]))).toEqual(["2222"]);
  });
  it("not the same row inside the radius", () => {
    expect(goneIds(note([row("1111", NEAR, "auto")]))).toEqual([]);
  });
  it("not without a place, whatever the rows say", () => {
    const text = note([row("2222", FAR, "auto")]);
    expect(farRows(text, { radius: 15 })).toEqual([]);
  });
});

describe("rows that stay", () => {
  const far = (...more: string[]) => note([row("2222", FAR, "auto"), ...more.map((u, n) => row(`3${n}33`, FAR, u))]);
  it("ja and nein outside the radius", () => {
    expect(goneIds(far("ja", "nein", "yes", "no"))).toEqual(["2222"]);
  });
  it("an auto row that no search added (not in stops-search), also one filled in with coordinates", () => {
    expect(goneIds(note([row("2222", FAR, "auto"), row("7777", FAR, "auto")]))).toEqual(["2222"]);
  });
  it("a row without coordinates, auto or not (kinds (a) and (b))", () => {
    const text = note([
      row("2222", FAR, "auto"),
      "| Aldi Nord | Aldi Nord | | | | auto |",
      "| Penny | Penny X | | | 5555 | auto |",
    ]);
    expect(goneIds(text)).toEqual(["2222"]);
  });
  it("a row with a hand id", () => {
    // even when the id is in the list of the ids a search added
    const text = note(
      [`| Penny | Mine | Weg | ${FAR} | hand:0123abcd | auto |`, row("2222", FAR, "auto")],
      "",
      FM.replace('  - "penny|3333"', '  - "hand:0123abcd"'),
    );
    expect(goneIds(text)).toEqual(["2222"]);
  });
  it("a row with an own price row of the Stores note", () => {
    const prices = "\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Penny 2222 | Milch | 1,19 |\n";
    expect(goneIds(note([row("2222", FAR, "auto"), row("1111", FAR, "auto")], prices))).toEqual(["1111"]);
  });
  it("a row that a product choice or a pin names", () => {
    const choices =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Penny 2222 | Bio Milch | yes |\n| Brot | Penny 1111 | | buy here |\n";
    expect(
      goneIds(note([row("2222", FAR, "auto"), row("1111", FAR, "auto"), row("3333", FAR, "auto")], choices)),
    ).toEqual(["3333"]);
  });
  it("a row with a store section of its name (place, distance, tips)", () => {
    const section = "\n## Penny 2222\n- Place: Somewhere\n- Tip: Closes early\n";
    expect(goneIds(note([row("2222", FAR, "auto"), row("1111", FAR, "auto")], section))).toEqual(["1111"]);
  });
  it("a cell of the user's own beyond the known columns", () => {
    const text = note([`${row("2222", FAR, "auto")} my note |`, row("1111", FAR, "auto")]);
    expect(goneIds(text)).toEqual(["1111"]);
  });
  it("rows with the same name stay together when one of them is named", () => {
    const prices = "\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Penny Twin | Milch | 1,19 |\n";
    const text = note(
      [row("2222", FAR, "auto", "Penny Twin"), row("3333", FAR, "auto", "Penny Twin"), row("1111", FAR, "auto")],
      prices,
    );
    expect(goneIds(text)).toEqual(["1111"]);
  });
  it("the last rows of a chain that the note names at chain level, and the last rows that would leave only no rows", () => {
    const prices = "\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Penny | Brot | 2,00 |\n";
    expect(goneIds(note([row("2222", FAR, "auto")], prices))).toEqual([]);
    expect(goneIds(note([row("2222", FAR, "auto"), row("1111", NEAR, "auto")], prices))).toEqual(["2222"]);
    expect(goneIds(note([row("2222", FAR, "auto"), row("8888", NEAR, "no")]))).toEqual([]);
  });
  it("a choice at the chain keeps no row", () => {
    const choices =
      "\n## Product choices\n\n| Item | Store | Product | Choice |\n| --- | --- | --- | --- |\n| Milch | Penny | Bio Milch | yes |\n";
    const prices = "\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Penny | Brot | 2,00 |\n";
    expect(goneIds(note([row("2222", FAR, "auto"), row("1111", NEAR, "auto")], choices + prices))).toEqual(["2222"]);
  });
});

describe("what is written", () => {
  it("a place change removes only the rows that go, and nothing else in the note changes", () => {
    const text = note([row("1111", NEAR, "auto"), row("2222", FAR, "auto"), row("3333", FAR, "yes")], "\nMy words.\n");
    const out = pruneFarText(text, "en");
    expect(ids(out.text)).toEqual(["1111", "3333"]);
    expect(out.gone.map((r) => r.stop.id)).toEqual(["2222"]);
    expect(out.text).toBe(text.replace(`${row("2222", FAR, "auto")}\n`, ""));
  });
  it("writes nothing when no row goes: the text comes back as it was", () => {
    const text = note([row("1111", NEAR, "auto"), row("3333", FAR, "no")]);
    const out = pruneFarText(text, "en");
    expect(out.text).toBe(text);
    expect(out.gone).toEqual([]);
  });
  it("keeps the line endings of the note", () => {
    const text = note([row("1111", NEAR, "auto"), row("2222", FAR, "auto")]).replace(/\n/g, "\r\n");
    expect(pruneFarText(text, "en").text).not.toMatch(/(^|[^\r])\n/);
  });
  it("a search that finishes removes them too, also for a chain it did not search, and says so", () => {
    const text = note([row("1111", NEAR, "auto"), row("2222", FAR, "auto"), row("3333", FAR, "ja")]);
    const found = [{ chain: "Penny", name: "Penny 1111", address: "Weg", lat: 52.53, lng: 13.41, id: "1111" }];
    const out = mergeStopsText(text, { found, home: HOME, radius: 15, searched: ["Kaufland"] }, "en");
    expect(ids(out.text)).toEqual(["1111", "3333"]);
    expect(out.result.counts).toMatchObject({ removed: 0, pruned: 1 });
    expect(out.result.written).toEqual(["penny|1111", "penny|3333"]);
    expect(out.result.rows.map((r) => r.stop.id)).toEqual(["1111", "3333"]);
  });
  it("a chain whose search failed loses its far leftovers, and they are counted apart from the merge", () => {
    const text = note([row("1111", NEAR, "auto"), row("2222", FAR, "auto")]);
    const out = mergeStopsText(
      text,
      { found: [], home: HOME, radius: 15, searched: ["Penny"], failed: ["Penny"] },
      "en",
    );
    expect(ids(out.text)).toEqual(["1111"]);
    expect(out.result.counts).toMatchObject({ removed: 0, pruned: 1, failed: ["penny"], prunedFailed: ["penny"] });
  });
  it("a search without a place removes nothing", () => {
    const text = note([row("2222", FAR, "auto")]);
    const out = mergeStopsText(text, { found: [], radius: 15, searched: [] }, "en");
    expect(ids(out.text)).toEqual(["2222"]);
  });
});

describe("the list", () => {
  it("shows every row, none hidden, and tells what each row outside the radius is", () => {
    const text = note([
      row("1111", NEAR, "auto"),
      row("2222", FAR, "auto"),
      row("3333", FAR, "ja"),
      row("7777", FAR, "auto"),
    ]);
    const items = stopGroups(text, HOME, 15).flatMap((g) => g.items);
    expect(items.map((i) => [i.name, i.far])).toEqual([
      ["Penny 1111", undefined],
      ["Penny 2222", "gone"],
      ["Penny 3333", "user"],
      ["Penny 7777", "kept"],
    ]);
  });
  it("a chain whose rows stay for the plan's sake is shown as kept, not as going", () => {
    const prices = "\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Penny | Brot | 2,00 |\n";
    const items = stopGroups(note([row("2222", FAR, "auto")], prices), HOME, 15).flatMap((g) => g.items);
    expect(items.map((i) => i.far)).toEqual(["kept"]);
  });
});
