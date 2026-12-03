// Self-written product titles; no real retailer data. A title with "oder" offers several products (src/productOr.ts).
import { describe, expect, it } from "vitest";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { splitTitleOr } from "../src/productOr";

const hit = (item: string, title: string): boolean =>
  scoreProduct(prepareItem(item), prepareProduct({ title })) !== null;

describe("splitTitleOr", () => {
  it("leaves a title without oder alone", () => {
    expect(splitTitleOr("Vollmilch, 3,5 % Fett")).toEqual([]);
    expect(splitTitleOr("Odermennig Tee")).toEqual([]);
  });
  it("splits at oder and keeps each part's words", () => {
    expect(splitTitleOr("Pfirsiche oder Birnen")).toEqual(["Pfirsiche", "Birnen"]);
    expect(splitTitleOr("Bio Pfirsiche oder Birnen 1 kg")).toEqual(["Bio Pfirsiche", "Birnen 1 kg"]);
  });
  it("completes an elided stem with the head of the next part", () => {
    const parts = splitTitleOr("Zimt- oder Rumstollen");
    expect(parts).toContain("Zimtstollen");
    expect(parts).toContain("Rumstollen");
    expect(parts).not.toContain("Zimt-");
  });
  it("gives no split for a part without words", () => {
    expect(splitTitleOr("Brot oder 3")).toEqual([]);
  });
});

describe("a title with oder is judged part by part", () => {
  it("the elided stem is no word of its own", () => {
    expect(hit("Zimt", "Zimt- oder Rumstollen")).toBe(false);
    expect(hit("Zimt", "Zimt oder Rumstollen")).toBe(true);
    expect(hit("Stollen", "Zimt- oder Rumstollen")).toBe(true);
  });
  it("keeps the completed word of an elided stem", () => {
    expect(hit("Rinderbrühe", "Hühner- oder Rinderbrühe")).toBe(true);
    expect(hit("Hühnerbrühe", "Hühner- oder Rinderbrühe")).toBe(true);
    expect(hit("Brühe", "Hühner- oder Rinderbrühe")).toBe(true);
  });
  it("keeps range offers", () => {
    expect(hit("Birnen", "Pfirsiche oder Birnen")).toBe(true);
    expect(hit("Pfirsiche", "Pfirsiche oder Birnen")).toBe(true);
    expect(hit("Spätzle", "Schupfnudeln oder Spätzle 500 g")).toBe(true);
  });
  it("keeps the size and numbers of the whole title for every part", () => {
    expect(hit("Milch 3,5 %", "Frische Vollmilch 3,5 % oder Bio Milch")).toBe(true);
  });
  it("rejects a part when the aisle of the whole title is another one", () => {
    expect(hit("Milch", "Vollmilch-Schokolade oder Karamell-Bonbons")).toBe(false);
    expect(hit("Tomatenmark", "Tomaten, Pastasauce oder Tomatenmark")).toBe(false);
  });
  it("does not let a word of another part complete a missing word", () => {
    expect(hit("Kürbiskernöl", "Kürbis oder Kernöl")).toBe(false);
  });
});
