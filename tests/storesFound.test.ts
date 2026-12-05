// What "Find stores" writes (#238, ADR 0012 "Markets", D4, #327): a row of the stops table with `Use` = `yes`, and hostile market labels. No
// store section with chain, market, region or prices lines. Pure.
import { describe, expect, it } from "vitest";
import { applyStoresEdit, editStoresNote, type StoresEdit } from "../src/storesEdit";
import { readStops } from "../src/stops";
import { parseStoresNote } from "../src/storesNote";

const NOTE =
  "# Stores\n\n## Lidl\n- Place: Berlin\n\n## Prices\n\n| Store | Item | Price |\n| --- | --- | --- |\n| Lidl | Milk | 1,09 |\n";
const penny = (name: string, label = "Penny, Hauptstr. 1, 50667 Köln"): StoresEdit => ({
  kind: "addFoundStore",
  name,
  chain: "penny",
  market: { id: "12345", label, region: "12A-03-45", nextRegion: "12A-04-45" },
});

const edekaEdit = (market: { lat?: number; lng?: number } = {}): StoresEdit => ({
  kind: "addFoundStore",
  name: "EDEKA Beispielstadt",
  chain: "edeka",
  market: { id: "700101", label: "EDEKA Beispiel, Musterweg 1, 50667 Beispielstadt", ...market },
});

describe("addFoundStore with a position (EDEKA's search page gives one)", () => {
  it("writes the coordinates, so the stop is on the route", () => {
    const text = applyStoresEdit(NOTE, edekaEdit({ lat: 50.94, lng: 6.96 }), "en");
    expect(readStops(text).rows[0].stop).toMatchObject({
      chainId: "edeka",
      id: "700101",
      lat: 50.94,
      lng: 6.96,
      use: "yes",
    });
  });
  it("writes a stop without position when there is none or it lies outside Germany", () => {
    for (const m of [{}, { lat: 50.94 }, { lat: 0.5, lng: 0.5 }]) {
      const row = readStops(applyStoresEdit(NOTE, edekaEdit(m), "en")).rows[0].stop;
      expect(row).toMatchObject({ chainId: "edeka", id: "700101" });
      expect(row.lat).toBeUndefined();
    }
  });
  it("refuses an id that is no EDEKA market id", () => {
    const bad: StoresEdit = {
      kind: "addFoundStore",
      name: "EDEKA Böse",
      chain: "edeka",
      market: { id: "7001/../x", label: "x" },
    };
    expect(editStoresNote(NOTE, bad, "en")).toMatchObject({ reason: "noop", text: NOTE });
  });
});

describe("addFoundStore", () => {
  it("adds a stop row with Use yes, the market id and the label as the address, and no store section", () => {
    const text = applyStoresEdit(NOTE, penny("Penny Köln"), "en");
    expect(text).toContain("## Branches");
    expect(text).toContain("| Chain | Store | Address | Coordinates | Id | Use |");
    const row = readStops(text).rows[0].stop;
    expect(row).toMatchObject({
      chain: "Penny",
      chainId: "penny",
      name: "Penny Köln",
      address: "Penny, Hauptstr. 1, 50667 Köln",
      id: "12345",
      use: "yes",
    });
    expect(text).not.toMatch(/- Chain:|- Market:|- Region:|- Next region:|- Prices:/);
    expect(parseStoresNote(text).stores.map((s) => s.name)).toEqual(["Lidl", "Branches"].slice(0, 1));
  });
  it("uses the headers and the Use word of a German note", () => {
    const text = applyStoresEdit("# Läden\n\n## Lidl\n- Ort: Berlin\n", penny("Penny Köln"), "de");
    expect(text).toContain("## Filialen");
    expect(text).toContain("| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |");
    expect(text).toMatch(/\| Penny \| Penny Köln \|.*\| 12345 \| ja \|/);
  });
  it("adds a chain without market (Aldi Nord) as a row without an id", () => {
    const text = applyStoresEdit(NOTE, { kind: "addFoundStore", name: "Aldi Nord", chain: "aldi-nord" }, "en");
    expect(readStops(text).rows[0].stop).toMatchObject({ chain: "Aldi Nord", chainId: "aldi-nord", use: "yes" });
    expect(readStops(text).rows[0].stop.id).toBeUndefined();
  });
  it("writes nothing for a name or a market that is a stop already", () => {
    const once = applyStoresEdit(NOTE, penny("Penny Köln"), "en");
    expect(editStoresNote(once, penny("penny köln"), "en")).toMatchObject({ reason: "clash", text: once });
    expect(editStoresNote(once, penny("Penny Ehrenfeld"), "en")).toMatchObject({ reason: "clash", text: once });
  });
  it("sees a legacy section of the beta with the same market as a stop already", () => {
    const beta = "# Stores\n\n## Penny Mitte\n- Chain: penny\n- Market: 12345 · x\n";
    expect(editStoresNote(beta, penny("Penny Köln"), "en").reason).toBe("clash");
  });
  it("refuses the name of the price book and a chain that is no slug", () => {
    expect(editStoresNote(NOTE, penny("Prices"), "en").reason).toBe("noop");
    expect(editStoresNote(NOTE, { kind: "addFoundStore", name: "X", chain: "a\n- Tip: x" }, "en").reason).toBe("noop");
  });
  it("makes a hostile label one line, defuses it last and keeps the note's structure", () => {
    const label = "Penny\n## Evil\n| a | b |\n![[x]] [[y]] `code` ${x}";
    const text = applyStoresEdit(NOTE, penny("Penny Köln", label), "en");
    const lines = text.split("\n");
    expect(lines.filter((l) => l.startsWith("## "))).toEqual(["## Lidl", "## Prices", "## Branches"]);
    const row = lines.find((l) => l.includes("| 12345 |")) ?? "";
    expect(row).not.toMatch(/!\[\[|(?<!\\)`/);
    expect(readStops(text).rows[0].stop.address).toMatch(/^Penny/);
  });
  it("cleans the store name first and defuses it last", () => {
    const text = applyStoresEdit(NOTE, penny("Penny <[img src=x> `a` [[y]]"), "en");
    const row = text.split("\n").find((l) => l.includes("| 12345 |")) ?? "";
    expect(row).not.toMatch(/\[\[|<\[|(?<!\\)`/);
    expect(readStops(text).rows).toHaveLength(1);
  });
  it("refuses a market id that would not read back", () => {
    const bad = (m: object) =>
      editStoresNote(NOTE, { kind: "addFoundStore", name: "P", chain: "penny", market: m } as StoresEdit, "en");
    expect(bad({ id: "1 2", label: "x" }).reason).toBe("noop");
    expect(bad({ id: "../x", label: "x" }).reason).toBe("noop");
  });
});

describe("removing a store with a legacy section", () => {
  it("takes the owned lines along", () => {
    const beta = "# Stores\n\n## Penny Köln\n- Chain: penny\n- Market: 12345 · x\n- Region: 1A\n- Next region: 2B\n";
    const text = applyStoresEdit(beta, { kind: "removeStore", name: "Penny Köln" }, "en");
    expect(text).not.toMatch(/Penny Köln|Next region|Region|Market/);
  });
});
