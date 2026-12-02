// What "Find stores" writes (#238, ADR 0012 "Markets"): the store section with chain, market, region, next region and the prices link, the
// correction of a region, and hostile market labels. Pure.
import { describe, expect, it } from "vitest";
import { applyStoresEdit, editStoresNote, type StoresEdit } from "../src/storesEdit";
import { parseStoresNote } from "../src/storesNote";

const NOTE =
  "# Stores\n\n## Lidl\n- Place: Berlin\n\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Lidl | Milk | 1,09 |\n";
const penny = (name: string, label = "Penny, Hauptstr. 1, 50667 Köln"): StoresEdit => ({
  kind: "addFoundStore",
  name,
  chain: "penny",
  market: { id: "12345", label, region: "12A-03-45", nextRegion: "12A-04-45" },
});

describe("addFoundStore", () => {
  it("writes chain, market, region, next region and link in order, before the price book", () => {
    const text = applyStoresEdit(NOTE, penny("Penny Köln"), "en");
    expect(text).toContain(
      "## Penny Köln\n- Chain: penny\n- Market: 12345 · Penny, Hauptstr. 1, 50667 Köln\n- Region: 12A-03-45\n- Next region: 12A-04-45\n- Prices: [[Prices/Penny Köln]]\n",
    );
    expect(text.indexOf("## Penny Köln")).toBeLessThan(text.indexOf("## Prices"));
    expect(parseStoresNote(text).stores.find((s) => s.name === "Penny Köln")).toMatchObject({
      chain: "penny",
      market: "12345 · Penny, Hauptstr. 1, 50667 Köln",
      region: "12A-03-45",
      nextRegion: "12A-04-45",
      prices: "[[Prices/Penny Köln]]",
    });
  });
  it("uses the labels and the folder of a German note", () => {
    const text = applyStoresEdit("# Läden\n\n## Lidl\n- Ort: Berlin\n", penny("Penny Köln"), "de");
    expect(text).toContain("- Kette: penny\n- Markt: 12345 · ");
    expect(text).toContain("- Region: 12A-03-45\n- Nächste Region: 12A-04-45\n- Preise: [[Preise/Penny Köln]]");
  });
  it("adds a chain without market (Aldi Nord) and leaves a missing next region out", () => {
    const text = applyStoresEdit(NOTE, { kind: "addFoundStore", name: "Aldi Nord", chain: "aldi-nord" }, "en");
    expect(text).toContain("## Aldi Nord\n- Chain: aldi-nord\n- Prices: [[Prices/Aldi Nord]]\n");
    const noNext = applyStoresEdit(
      NOTE,
      { ...penny("Penny"), market: { id: "1234", label: "x", region: "1A" } } as StoresEdit,
      "en",
    );
    expect(noNext).not.toContain("Next region");
  });
  it("writes nothing for a name or a market that is in the note already", () => {
    const once = applyStoresEdit(NOTE, penny("Penny Köln"), "en");
    expect(editStoresNote(once, penny("penny köln"), "en")).toMatchObject({ reason: "clash", text: once });
    expect(editStoresNote(once, penny("Penny Ehrenfeld"), "en")).toMatchObject({ reason: "clash", text: once });
  });
  it("refuses the name of the price book and a chain that is no slug", () => {
    expect(editStoresNote(NOTE, penny("Prices"), "en").reason).toBe("noop");
    expect(editStoresNote(NOTE, { kind: "addFoundStore", name: "X", chain: "a\n- Tip: x" }, "en").reason).toBe("noop");
  });
  it("makes a hostile label one line, defuses it last and keeps the note's structure", () => {
    const label = "Penny\n## Evil\n| a | b |\n![[x]] [[y]] `code` ${x}";
    const text = applyStoresEdit(NOTE, penny("Penny Köln", label), "en");
    const lines = text.split("\n");
    expect(lines.filter((l) => l.startsWith("## ")).map((l) => l)).toEqual(["## Lidl", "## Penny Köln", "## Prices"]);
    const line = lines.find((l) => l.startsWith("- Market:")) ?? "";
    expect(line).not.toMatch(/!\[\[|(?<!\\)`/);
    const store = parseStoresNote(text).stores.find((s) => s.name === "Penny Köln");
    expect(store?.market).toMatch(/^12345 · Penny/);
    expect(store?.chain).toBe("penny");
  });
  it("cleans the store name first and defuses the heading last", () => {
    const text = applyStoresEdit(NOTE, penny("Penny <[img src=x> `a` [[y]]"), "en");
    const heading = text.split("\n").find((l) => l.startsWith("## Penny")) ?? "";
    expect(heading).not.toMatch(/\[\[|<\[|(?<!\\)`/);
    expect(parseStoresNote(text).stores.some((s) => s.chain === "penny")).toBe(true);
  });
  it("refuses a market id or region that would not read back", () => {
    const bad = (m: object) =>
      editStoresNote(NOTE, { kind: "addFoundStore", name: "P", chain: "penny", market: m } as StoresEdit, "en");
    expect(bad({ id: "1 2", label: "x" }).reason).toBe("noop");
    expect(bad({ id: "12", label: "x", region: "Tuscany" }).reason).toBe("noop");
    expect(bad({ id: "12", label: "" }).reason).toBe("noop");
  });
});

describe("marketRegion", () => {
  const stored = applyStoresEdit(NOTE, penny("Penny Köln"), "en");
  it("sets the region and removes the next region the list no longer names", () => {
    const text = applyStoresEdit(
      stored,
      { kind: "marketRegion", name: "Penny Köln", id: "12345", region: "99Z-01-01" },
      "en",
    );
    expect(text).toContain("- Region: 99Z-01-01\n- Prices:");
    expect(text).not.toContain("Next region");
  });
  it("writes nothing when the store has another market now", () => {
    const r = editStoresNote(stored, { kind: "marketRegion", name: "Penny Köln", id: "999", region: "1A" }, "en");
    expect(r).toMatchObject({ reason: "notFound", text: stored });
  });
});

describe("removing a store with a next region", () => {
  it("takes the next region line along", () => {
    const stored = applyStoresEdit(NOTE, penny("Penny Köln"), "en");
    const text = applyStoresEdit(stored, { kind: "removeStore", name: "Penny Köln" }, "en");
    expect(text).not.toMatch(/Penny Köln|Next region|Region/);
  });
  it("taking the chain away removes the next region too", () => {
    const stored = applyStoresEdit(NOTE, penny("Penny Köln"), "en");
    const text = applyStoresEdit(
      stored,
      { kind: "saveStore", name: "Penny Köln", was: "Penny Köln", chain: { from: "penny", to: "" } },
      "en",
    );
    expect(text).not.toMatch(/Next region|Region|Market/);
  });
});
