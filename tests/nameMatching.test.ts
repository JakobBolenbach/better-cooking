// Self-written names and titles; no real retailer data. List names that never met a shelf name (issue #681): a part of a plant
// ("Knoblauchzehe"), alternatives with "oder" ("Sahne oder Crème fraîche"), a whole spice under its own compound ("Muskat" and
// "Muskatnuss") and a taste adjective ("Äpfel säuerlich"). Every new way to a hit has its counter examples: a wrong price is worse than none.
import { describe, expect, it } from "vitest";
import { buyNames } from "../src/buyName";
import { splitOr } from "../src/buyOr";
import { headOfPart, withoutParts } from "../src/partWords";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { wholeSpice } from "../src/spiceForm";

const hit = (item: string, title: string, unit?: string): boolean =>
  scoreProduct(prepareItem(item, unit), prepareProduct({ title })) !== null;

describe("a part of a plant meets the shelf name of the plant", () => {
  it.each([
    ["Knoblauchzehe", "Knoblauch"],
    ["Knoblauchzehen", "Knoblauch 3 Stück"],
    ["Knoblauchzehe", "Bio Knoblauch weiß 250 g"],
    ["Thymianzweig", "Thymian 20 g"],
    ["Petersilienbund", "Petersilie glatt"],
    ["Lorbeerblatt", "Lorbeer 10 g"],
    ["Lorbeerblatt", "Lorbeerblätter 10 g"],
    ["Rosmarinzweige", "Rosmarin"],
    ["Basilikumblätter", "Basilikum 1 Topf"],
  ])("%s meets %s", (item, title) => expect(hit(item, title)).toBe(true));

  it("still meets the compound as the shelf writes it", () => {
    expect(hit("Knoblauchzehen", "Knoblauchzehen 100 g")).toBe(true);
    expect(hit("Lorbeerblatt", "Lorbeerblatt")).toBe(true);
  });

  it.each([
    ["Knoblauchzehe", "Knoblauchbaguette"],
    ["Knoblauchzehe", "Knoblauch Baguette 175 g"],
    ["Knoblauchzehe", "Knoblauchsauce 250 ml"],
    ["Knoblauchzehe", "Knoblauchbrot"],
    ["Knoblauchzehe", "Knoblauchöl 250 ml"],
    ["Petersilienbund", "Petersilienwurzel"],
    ["Thymianzweig", "Thymiantee"],
  ])("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));

  it("meets exactly what the plain name meets", () => {
    for (const title of [
      "Knoblauch Granulat 40 g",
      "Knoblauchpulver 40 g",
      "Knoblauch Pesto",
      "Zwiebeln 1 kg",
      "Basilikum",
    ]) {
      expect(hit("Knoblauchzehe", title), title).toBe(hit("Knoblauch", title));
    }
  });

  it("cuts only a plant head: a snack or a spice of another aisle keeps its name", () => {
    expect(headOfPart("Salzstange")).toBeUndefined();
    expect(headOfPart("Käsestange")).toBeUndefined();
    expect(headOfPart("Zuckerstange")).toBeUndefined();
    expect(headOfPart("Brotstange")).toBeUndefined();
    expect(headOfPart("Gelatineblatt")).toBeUndefined();
    expect(headOfPart("Weinblatt")).toBeUndefined();
    expect(headOfPart("Kopf")).toBeUndefined();
    expect(headOfPart("Knoblauchzehen")).toBe("knoblauch");
    expect(withoutParts("2 Knoblauchzehen, fein").text).toBe("2 knoblauch, fein");
    expect(hit("Salzstange", "Salz 1 kg")).toBe(false);
    expect(hit("Salzstangen", "Salzstangen 200 g")).toBe(true);
  });

  it("a spice in sticks is a form of the spice, not the ground one", () => {
    expect(hit("Zimtstange", "Zimt Stangen 20 g")).toBe(true);
    expect(hit("Zimtstange", "Zimtstangen")).toBe(true);
    expect(hit("Zimtstange", "Zimt gemahlen 40 g")).toBe(false);
    expect(hit("Zimtstange", "Zimt Plätzchen 200 g")).toBe(false);
  });
});

describe("a whole spice meets the plain spice name, a word that only starts like it does not", () => {
  it.each([
    ["Muskat", "Muskatnuss"],
    ["Muskat", "Muskatnüsse ganz 25 g"],
    ["Muskat", "Muskatnuss gemahlen 30 g"],
    ["Muskat", "Muskat gemahlen 30 g"],
    ["Zimt", "Zimtstangen 20 g"],
  ])("%s meets %s", (item, title) => expect(hit(item, title)).toBe(true));

  it.each([
    ["Muskat", "Muskateller Weißwein 0,75 l"],
    ["Muskat", "Muskateller"],
    ["Muskat", "Muskat Weißwein 0,75 l"],
    ["Muskat", "Muskatellersalbei"],
    ["Muskat", "Muskatkürbis"],
    ["Muskat", "Muskatnuss Likör"],
    ["Zimt", "Zimtschnecke"],
  ])("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));

  it("completes only a listed spice head with a whole form", () => {
    expect(wholeSpice("muskat", "muskatnuss")).toBe(true);
    expect(wholeSpice("zimt", "zimtstang")).toBe(true);
    expect(wholeSpice("muskat", "muskatell")).toBe(false);
    expect(wholeSpice("butter", "butternuss")).toBe(false);
    expect(wholeSpice("kokos", "kokosnuss")).toBe(false);
  });
});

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
