// "und" between two nouns and "neutrales Öl" in a buy name (#342 class "pairs" and "adjective as required word").
import { describe, expect, it } from "vitest";
import { buyNames } from "../src/buyName";
import { splitOr } from "../src/buyOr";

describe("'und' between two known nouns", () => {
  it("cuts into two names", () => {
    expect(splitOr("Salz und Pfeffer")).toEqual(["Salz", "Pfeffer"]);
    expect(splitOr("Salz und schwarzer Pfeffer")).toEqual(["Salz", "schwarzer Pfeffer"]);
    expect(buyNames("Zucker und Zimt")).toEqual(["Zucker", "Zimt"]);
  });
  it("keeps a name whole where a side is no noun of its own", () => {
    for (const t of [
      "Bio oder normale Eier",
      "Dinkel oder Weizen Tortillas",
      "Frucht und Nuss Mischung",
      "Dinkel und Weizen Tortillas",
      "rote und gelbe Paprika",
      "Salz und Pfeffer Mischung",
      "Salz, Pfeffer und Zucker",
      "Wolle und Pfeffer",
    ]) {
      expect(splitOr(t), t).toEqual([t]);
    }
  });
});

describe("neutral oil", () => {
  it("is sunflower and rapeseed oil", () => {
    expect(buyNames("neutrales Öl")).toEqual(["Sonnenblumenöl", "Rapsöl"]);
    expect(buyNames("Ghee oder neutrales Öl")).toEqual(["Ghee", "Sonnenblumenöl"]);
    expect(buyNames("neutral oil")).toEqual(["Sonnenblumenöl", "Rapsöl"]);
  });
  it("leaves other oils alone", () => {
    expect(buyNames("Olivenöl")).toEqual(["Olivenöl"]);
    expect(buyNames("neutraler Essig")).toEqual(["neutraler Essig"]);
  });
});
