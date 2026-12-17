// Self-written names and titles; no real retailer data. List names that never met a shelf name (issue #681): alternatives with "oder"
// ("Sahne oder Crème fraîche") and a taste adjective ("Äpfel säuerlich"). Every new way to a hit has its counter examples: a wrong price is worse than none.
import { describe, expect, it } from "vitest";
import { buyNames } from "../src/buyName";
import { splitOr } from "../src/buyOr";
import { wantedOf } from "../src/fetchPlan";
import { normalize } from "../src/ingredientWords";
import { TASTE_WORDS } from "../src/productMatchWords";
import { canon } from "../src/productGuards";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";

const hit = (item: string, title: string, unit?: string): boolean =>
  scoreProduct(prepareItem(item, unit), prepareProduct({ title })) !== null;

describe("a taste adjective does not block a product", () => {
  it.each([
    ["Äpfel säuerlich", "Äpfel Elstar 1 kg"],
    ["säuerliche Äpfel", "Äpfel 1 kg"],
    ["Äpfel, säuerlich", "Äpfel Elstar 1 kg"],
    ["Äpfel säuerlich", "Äpfel säuerlich 1 kg"],
    ["knackige Äpfel", "Äpfel 1 kg"],
    ["aromatische Tomaten", "Tomaten 500 g"],
  ])("%s meets %s", (item, title) => expect(hit(item, title)).toBe(true));

  it.each([
    ["Äpfel säuerlich", "Apfelsaft 1 l"],
    ["Äpfel säuerlich", "Apfelmus 360 g"],
    ["Äpfel säuerlich", "Birnen 1 kg"],
    ["aromatische Tomaten", "Tomatenmark 200 g"],
  ])("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));

  it("reads declined forms in an item and in a title alike", () => {
    const plain = scoreProduct(prepareItem("Birnen"), prepareProduct({ title: "Birnen 1 kg" }));
    for (const title of ["Saftige Birnen 1 kg", "Birnen saftig 1 kg", "Saftiger Birne 1 kg"])
      expect(scoreProduct(prepareItem("saftige Birnen"), prepareProduct({ title })), title).toBe(plain);
    expect(hit("saftiger Apfel", "Saftige Äpfel 1 kg")).toBe(true);
    expect(hit("knackige Äpfel", "Knackiger Apfel 1 kg")).toBe(true);
  });

  it("drops a word of taste only for fresh produce", () => {
    expect(hit("fruchtiger Essig", "Essig 1 l")).toBe(false);
    expect(hit("aromatischer Reis", "Reis 1 kg")).toBe(false);
    expect(hit("saftiger Schinken", "Schinken 200 g")).toBe(false);
    expect(hit("fruchtiger Joghurt", "Joghurt 500 g")).toBe(false);
    expect(hit("fruchtiger Essig", "Fruchtiger Essig 1 l")).toBe(true);
    expect(hit("saftiger Schinken", "Saftiger Schinken 200 g")).toBe(true);
  });

  it("does not turn a taste adjective into another product", () => {
    expect(hit("fruchtiger Joghurt", "Fruchtjoghurt Erdbeer 150 g")).toBe(false);
    expect(hit("saftige Birnen", "Apfelsaft 1 l")).toBe(false);
    expect(hit("saftige Birnen", "Käse 200 g")).toBe(false);
    expect(hit("saftig", "Apfelsaft 1 l")).toBe(false);
    expect(hit("Schinken", "Schinken saftig 200 g")).toBe(true);
  });

  it("has no empty key, and the list names with and without the adjective are one fetch item", () => {
    expect(TASTE_WORDS.every((w) => canon(normalize(w)).length > 2)).toBe(true);
    const wanted = wantedOf([
      { key: "a", name: "Äpfel säuerlich" },
      { key: "b", name: "Äpfel" },
    ]);
    expect(wanted).toHaveLength(1);
  });

  it("keeps the adjectives that tell products apart", () => {
    expect(hit("saure Sahne", "Schlagsahne 200 g")).toBe(false);
    expect(hit("scharfer Senf", "Senf mild 200 ml")).toBe(false);
    expect(hit("rote Zwiebeln", "Zwiebeln 1 kg")).toBe(false);
  });
});

describe("oder cuts a name before a compound noun phrase", () => {
  it("gives Sahne and Crème fraîche two names", () => {
    expect(splitOr("Sahne oder Crème fraîche")).toEqual(["Sahne", "Crème fraîche"]);
    expect(buyNames("Sahne oder Crème fraîche")).toEqual(["Sahne", "Crème fraîche"]);
    expect(buyNames("Frischkäse oder Crème fraîche")).toEqual(["Frischkäse", "Crème fraîche"]);
    expect(buyNames("Schlagsahne oder Crème fraîche")).toEqual(["Schlagsahne", "Crème fraîche"]);
  });
  it("cuts a left noun that ends with the head of the right side", () => {
    expect(splitOr("Trockenhefe oder frische Hefe")).toEqual(["Trockenhefe", "frische Hefe"]);
  });
  it("cuts an English noun that ends with the right head, and leaves a known adjective alone", () => {
    expect(splitOr("Buttermilk or whole milk")).toEqual(["Buttermilk", "whole milk"]);
    expect(splitOr("Tomaten oder Rote Bete")).toEqual(["Tomaten oder Rote Bete"]); // unchanged: "Rote" is a known adjective
  });
  it("each side is matched as its own name", () => {
    expect(hit("Sahne", "Schlagsahne 200 g")).toBe(true);
    expect(hit("Crème fraîche", "Crème fraîche 150 g")).toBe(true);
    expect(buyNames("Sahne oder Crème fraîche").map((n) => hit(n, "Crème fraîche 150 g"))).toEqual([false, true]);
    expect(prepareItem("Sahne oder Crème fraîche").words).toEqual(prepareItem("Sahne").words);
  });
  it("leaves a name whose right side starts with an adjective alone", () => {
    expect(splitOr("Pilze oder frische Kräuter")).toEqual(["Pilze oder frische Kräuter"]);
    expect(splitOr("Pilze oder Frische Kräuter")).toEqual(["Pilze oder Frische Kräuter"]);
    expect(splitOr("chicken or Vegetable stock")).toHaveLength(1);
  });
  it("keeps Hefe oder Trockenhefe as two names", () => {
    expect(buyNames("Hefe oder Trockenhefe")).toEqual(["Hefe", "Trockenhefe"]);
    expect(hit("Trockenhefe", "Trockenhefe 7 g")).toBe(true);
    expect(hit("Hefe", "Trockenhefe 7 g")).toBe(false);
  });
});
