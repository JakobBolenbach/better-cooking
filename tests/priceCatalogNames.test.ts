// The file name of a prices note (one per chain) and the market id of a market line (#238, ADR 0012 D1).
import { describe, expect, it } from "vitest";
import { catalogBaseName, marketId } from "../src/priceCatalogNames";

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

describe("marketId", () => {
  it("reads the market id of the line as its first part", () => {
    expect(marketId("1930734 · Köln Eigelstein")).toBe("1930734");
    expect(marketId("rie/bochum · Globus Bochum")).toBe("rie/bochum");
    expect(marketId("no id!")).toBeUndefined();
    expect(marketId(undefined)).toBeUndefined();
  });
});
