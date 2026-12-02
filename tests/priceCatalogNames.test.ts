// Where the fetched-prices note of a store lives and what its link says (#238, ADR 0012).
import { describe, expect, it } from "vitest";
import { catalogBaseName, catalogLink, catalogNames, linkBase, marketId, retargetLink } from "../src/priceCatalogNames";

describe("catalogBaseName", () => {
  it("replaces the characters a file name cannot have by a space, folds spaces and trims", () => {
    expect(catalogBaseName("Aldi Nord")).toBe("Aldi Nord");
    expect(catalogBaseName('  A/B: C*D?E"F<G>H|I#J^K[L]M\\N  ')).toBe("A B C D E F G H I J K L M N");
    expect(catalogBaseName("a\tb\nc")).toBe("a b c");
  });
  it("never gives an empty or dots-only name", () => {
    expect(catalogBaseName("///")).toBe("Store");
    expect(catalogBaseName("..")).toBe("Store");
    expect(catalogBaseName("")).toBe("Store");
  });
  it("cuts a very long name", () => {
    expect(catalogBaseName("x".repeat(300))).toHaveLength(80);
  });
});

describe("catalogNames", () => {
  it("gives the store name, and the market id to stores that give the same name", () => {
    const names = catalogNames([
      { id: "penny koeln", name: "Penny", market: "1930734" },
      { id: "penny 2", name: "penny", market: "77" },
      { id: "aldi", name: "Aldi" },
    ]);
    expect(names.get("penny koeln")).toBe("Penny 1930734");
    expect(names.get("penny 2")).toBe("penny 77");
    expect(names.get("aldi")).toBe("Aldi");
  });
  it("numbers stores that still clash (no market id)", () => {
    const names = catalogNames([
      { id: "a", name: "Edeka" },
      { id: "b", name: "EDEKA" },
    ]);
    expect([...names.values()]).toEqual(["Edeka", "EDEKA 2"]);
  });
  it("reads the market id of the line as its first part", () => {
    expect(marketId("1930734 · Köln Eigelstein")).toBe("1930734");
    expect(marketId("no id!")).toBeUndefined();
    expect(marketId(undefined)).toBeUndefined();
  });
});

describe("the Prices link", () => {
  it("gives the note name, never a folder", () => {
    expect(linkBase("[[Preise/Aldi Nord]]")).toBe("Aldi Nord");
    expect(linkBase("[[Preise/Aldi Nord|Aldi]]")).toBe("Aldi Nord");
    expect(linkBase("[[../../Secret/diary.md]]")).toBe("diary");
    expect(linkBase("[[Aldi#Angebote]]")).toBe("Aldi");
  });
  it("is nothing for text that is no single link", () => {
    expect(linkBase("Aldi")).toBeUndefined();
    expect(linkBase("[[A]] and [[B]]")).toBeUndefined();
    expect(linkBase(undefined)).toBeUndefined();
    expect(linkBase("[[]]")).toBeUndefined();
  });
  it("is written with the folder and kept with it when it is retargeted", () => {
    expect(catalogLink("Aldi Nord", "Preise")).toBe("[[Preise/Aldi Nord]]");
    expect(retargetLink("[[Preise/Aldi Nord]]", "Aldi Süd", "Preise")).toBe("[[Preise/Aldi Süd]]");
    expect(retargetLink("[[Prices/Aldi|my Aldi]]", "Lidl", "Preise")).toBe("[[Prices/Lidl|my Aldi]]");
    expect(retargetLink("[[Aldi]]", "Lidl", "Preise")).toBe("[[Lidl]]");
    expect(retargetLink("not a link", "Lidl", "Preise")).toBe("[[Preise/Lidl]]");
  });
});
