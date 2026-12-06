// "und" pairs and "neutrales Öl" in a buy name (#342 class "pairs" and "adjective as required word").
import { describe, expect, it } from "vitest";
import { buyNames } from "../src/buyName";
import { splitOr } from "../src/buyOr";

describe("'und' is not cut at buy-name level", () => {
  // Cutting would make the second noun a fallback for the first (a pepper price for the line "Salz und Pfeffer"); two items need a
  // split where list lines are built (src/splitAnd.ts). The buy name itself stays one name.
  it("keeps every pair whole", () => {
    for (const t of [
      "Salz und Pfeffer",
      "Knoblauch und Ingwer",
      "Öl und Essig",
      "Bio oder normale Eier",
      "Dinkel oder Weizen Tortillas",
      "Frucht und Nuss Mischung",
      "Dinkel und Weizen Tortillas",
      "rote und gelbe Paprika",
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
  it("reads the common variants", () => {
    for (const t of [
      "neutrales Pflanzenöl",
      "neutrales Speiseöl",
      "neutral cooking oil",
      "neutrales Öl zum Anbraten",
      "neutral oil for frying",
    ]) {
      expect(buyNames(t), t).toEqual(["Sonnenblumenöl", "Rapsöl"]);
    }
  });
  it("reads geschmacksneutral, neutral-tasting, long use phrases and container phrases", () => {
    for (const t of [
      "geschmacksneutrales Öl",
      "geschmacksneutrales Pflanzenöl",
      "neutral-tasting oil",
      "neutrales Öl zum Braten und Frittieren",
      "neutrales Öl für die Pfanne",
      "neutral oil for deep-frying",
      "neutrales Öl aus der Flasche",
    ]) {
      expect(buyNames(t), t).toEqual(["Sonnenblumenöl", "Rapsöl"]);
    }
  });
  it("drops only the adjective before a concrete oil", () => {
    expect(buyNames("neutrales Rapsöl")).toEqual(["Rapsöl"]);
    expect(buyNames("neutrales Sonnenblumenöl")).toEqual(["Sonnenblumenöl"]);
    expect(buyNames("neutrales Bratöl zum Braten")).toEqual(["Bratöl"]);
    expect(buyNames("geschmacksneutrales Rapsöl")).toEqual(["Rapsöl"]);
  });
  it("keeps neutral where it tells the variety apart (coconut, sesame)", () => {
    for (const n of [
      "geschmacksneutrales Kokosöl",
      "neutrales Kokosöl",
      "neutrales Sesamöl",
      "neutral coconut oil",
      "neutral sesame oil",
      "neutrales Olivenöl",
    ])
      expect(buyNames(n)).toEqual([n]);
    expect(buyNames("neutral canola oil")).toEqual(["canola oil"]);
  });
  it("keeps the alternatives of the recipe before the second oil", () => {
    expect(buyNames("neutrales Öl oder Butter")).toEqual(["Sonnenblumenöl", "Butter"]);
    expect(buyNames("Butter, ersatzweise neutrales Öl")).toEqual(["Butter", "Sonnenblumenöl"]);
  });
  it("leaves other oils alone", () => {
    expect(buyNames("Olivenöl")).toEqual(["Olivenöl"]);
    expect(buyNames("neutraler Essig")).toEqual(["neutraler Essig"]);
    expect(buyNames("neutrales Olivenöl extra vergine")).toEqual(["neutrales Olivenöl extra vergine"]);
  });
});
