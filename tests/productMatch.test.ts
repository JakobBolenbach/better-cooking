// Self-written product titles; no real retailer data. The rule: when in doubt, different (src/productMatch.ts).
import { describe, expect, it } from "vitest";
import { matchPerStore, matchProducts, prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";

const hit = (item: string, title: string, brand?: string, unit?: string): boolean =>
  scoreProduct(prepareItem(item, unit), prepareProduct({ title, brand })) !== null;

// [item, product title]
const MATCH: [string, string][] = [
  ["Zwiebeln", "Zwiebeln 1 kg"],
  ["Zwiebeln", "Gemüsezwiebeln 2 kg"],
  ["Zwiebel", "Speisezwiebeln im Netz"],
  ["rote Zwiebeln", "Rote Zwiebeln 500 g"],
  ["Mehl", "Weizenmehl Type 405"],
  ["Mehl", "Mehl 1 kg"],
  ["Weizenmehl Type 405", "Weizenmehl Type 405 1 kg"],
  ["Dinkelmehl", "Dinkelmehl Type 630 1 kg"],
  ["Tomaten", "Strauchtomaten 500 g"],
  ["Tomaten", "Kirschtomaten 250 g"],
  ["Passierte Tomaten", "Tomaten passiert 500 g"],
  ["Kartoffeln", "Speisekartoffeln festkochend 2,5 kg"],
  ["Kartoffeln festkochend", "Kartoffeln festkochend 2 kg"],
  ["Möhren", "Karotten 1 kg"],
  ["Karotten", "Bundmöhren"],
  ["Milch", "Frische Vollmilch 3,5% 1 l"],
  ["Milch 1,5%", "H-Milch 1,5% 1 l"],
  ["Butter", "Süßrahmbutter 250 g"],
  ["Butter", "Deutsche Markenbutter 250 g"],
  ["Eier", "Bio Eier 10 Stück"],
  ["Eier", "Freilandeier 6 Stück"],
  ["Sahne", "Schlagsahne 30% 200 g"],
  ["Spaghetti", "Spaghetti Nr. 5 500 g"],
  ["Nudeln", "Hartweizennudeln 500 g"],
  ["Olivenöl", "Olivenöl nativ extra 0,75 l"],
  ["Öl", "Sonnenblumenöl 1 l"],
  ["Knoblauch", "Knoblauch 3 Stück"],
  ["Gurke", "Salatgurke"],
  ["Äpfel", "Äpfel Elstar 1 kg"],
  ["Apfel", "Tafeläpfel 1,5 kg"],
  ["Zucker", "Zucker 1 kg"],
  ["Zucker", "Kristallzucker 1 kg"],
  ["Reis", "Basmatireis 1 kg"],
  ["Haferflocken", "Haferflocken zart 500 g"],
  ["Paprika", "Spitzpaprika rot 2 Stück"],
  ["Zitronen", "Zitronen 4 Stück"],
  ["Hackfleisch", "Rinderhackfleisch 500 g"],
  ["Tomatensauce", "Tomatensauce Basilikum 400 g"],
  ["Backpulver", "Backpulver 6 x 15 g"],
  ["Käse", "Reibekäse 200 g"],
  ["Joghurt", "Joghurt mild 3,5% 500 g"],
  ["Brühe", "Gemüsebrühe 8 Würfel"],
  ["Erdnussbutter", "Erdnussbutter crunchy 340 g"],
];

// [item, product title]
const NO_MATCH: [string, string][] = [
  ["Zwiebeln", "Röstzwiebeln 150 g"],
  ["Zwiebeln", "Zwiebelbrot 500 g"],
  ["Zwiebeln", "Zwiebelringe TK 400 g"],
  ["Zwiebeln", "Zwiebelringe frozen"],
  ["Zwiebeln", "Zwiebelpulver 40 g"],
  ["Zwiebeln", "Zwiebel Suppe 1 l"],
  ["Zwiebeln", "Rote Bete 500 g"],
  ["rote Zwiebeln", "Gemüsezwiebeln 2 kg"],
  ["Tomaten", "Tomatenmark 200 g"],
  ["Tomaten", "Tomaten passiert 500 g"],
  ["Tomaten", "Tomatenketchup 500 ml"],
  ["Tomaten", "Gehackte Tomaten in Dose 400 g"],
  ["Mehl", "Hafermilch 1 l"],
  ["Mehl", "Kokosmehl 500 g"],
  ["Dinkelmehl", "Weizenmehl Type 405 1 kg"],
  ["Weizenmehl Type 405", "Weizenmehl Type 550 1 kg"],
  ["Milch", "Hafermilch 1 l"],
  ["Milch", "Kokosmilch 400 ml"],
  ["Milch", "Buttermilch 500 ml"],
  ["Milch 1,5%", "H-Milch 3,5% 1 l"],
  ["Butter", "Erdnussbutter 340 g"],
  ["Butter", "Kräuterbutter 100 g"],
  ["Butter", "Buttermilch 500 ml"],
  ["Hefe", "Trockenhefe 7 g"],
  ["Zucker", "Backzucker Vanille 3 Stück"],
  ["Zucker", "Zuckerrübensirup 450 g"],
  ["Knoblauch", "Knoblauchpulver 40 g"],
  ["Knoblauch", "Lauch 500 g"],
  ["Kartoffeln", "Kartoffelchips 175 g"],
  ["Kartoffeln", "Kartoffel Chips Paprika 150 g"],
  ["Kartoffeln", "Kartoffelsalat 400 g"],
  ["Kartoffeln", "Backkartoffeln 2 kg"],
  ["Äpfel", "Apfelsaft 1 l"],
  ["Äpfel", "Apfelmus 360 g"],
  ["Reis", "Reismilch 1 l"],
  ["Reis", "Reisessig 250 ml"],
  ["Nudeln", "Nudelsoße 400 g"],
  ["Eier", "Schokoladeneier 150 g"],
  ["Sahne", "Hafersahne 250 ml"],
  ["Käse", "Käsekuchen 500 g"],
  ["Gurke", "Gurkenglas 370 g"],
  ["Paprika", "Paprikapulver edelsüß 50 g"],
  ["Mandeln", "Mandelmilch 1 l"],
  ["Sesam", "Sesamöl 250 ml"],
];

describe("matches", () => {
  it.each(MATCH)("%s meets %s", (item, title) => {
    expect(hit(item, title)).toBe(true);
  });
});

describe("no match", () => {
  it.each(NO_MATCH)("%s does not meet %s", (item, title) => {
    expect(hit(item, title)).toBe(false);
  });
});

describe("brand and size words", () => {
  it("takes the brand field off the title", () => {
    expect(hit("Mehl", "Goldkorn Weizenmehl 1 kg", "Goldkorn")).toBe(true);
    expect(hit("Zwiebeln", "Zwiebelbrot Goldkorn", "Goldkorn")).toBe(false);
  });
  it("takes leading ALL-CAPS words off a title without a brand, but not TK", () => {
    expect(hit("Zwiebeln", "SONNENFELD Gemüsezwiebeln 1 kg")).toBe(true);
    expect(hit("Zwiebeln", "TK Zwiebelringe")).toBe(false);
    expect(hit("Erbsen", "TK Erbsen 450 g")).toBe(true);
  });
  it("ignores sizes and marketing words", () => {
    expect(hit("Zwiebeln", "Zwiebeln XXL Aktion 10er 3 kg")).toBe(true);
    expect(hit("Zwiebeln", "Zwiebeln verschiedene Sorten")).toBe(true);
  });
  it("lets the item have the processed form itself", () => {
    expect(hit("Tomatenmark", "Tomatenmark 200 g")).toBe(true);
    expect(hit("Zwiebelpulver", "Zwiebelpulver 40 g")).toBe(true);
    expect(hit("Röstzwiebeln", "Röstzwiebeln 150 g")).toBe(true);
    expect(hit("Gehackte Tomaten", "Tomaten gehackt 400 g")).toBe(true);
    expect(hit("Trockenhefe", "Trockenhefe 7 g")).toBe(true);
  });
  it("an item without words matches nothing", () => {
    expect(hit("", "Zwiebeln")).toBe(false);
    expect(hit("500 g", "Zwiebeln 500 g")).toBe(false);
  });
});

describe("the aisle guard", () => {
  it("drops a product of another aisle, allows 'other'", () => {
    expect(prepareProduct({ title: "Zwiebelringe TK" }).aisle).toBe("frozen");
    expect(hit("Zwiebeln", "Zwiebel Ringe tiefgekühlt")).toBe(false);
    expect(prepareItem("Spezialwort").aisle).toBe("other");
    expect(hit("Spezialwort", "Spezialwort 100 g")).toBe(true);
  });
});

describe("score and top per store", () => {
  const products = [
    { title: "Gemüsezwiebeln 2 kg", store: "a" },
    { title: "Rote Zwiebeln 500 g", store: "a" },
    { title: "Zwiebeln 1 kg", store: "a" },
    { title: "Zwiebeln Bio 750 g", store: "a" },
    { title: "Zwiebeln im Netz", store: "b" },
    { title: "Zwiebelbrot", store: "b" },
    { title: "Mehl", store: "c" },
  ];
  it("ranks the generic product first and keeps the order on a tie", () => {
    const top = matchProducts("Zwiebeln", products.slice(0, 4), 3);
    expect(top.map((m) => m.product.title)).toEqual(["Zwiebeln 1 kg", "Zwiebeln Bio 750 g", "Gemüsezwiebeln 2 kg"]);
  });
  it("keeps at most three, and a store without a match out", () => {
    const per = matchPerStore("Zwiebeln", products);
    expect(per.get("a")).toHaveLength(3);
    expect(per.get("b")?.map((m) => m.product.title)).toEqual(["Zwiebeln im Netz"]);
    expect(per.has("c")).toBe(false);
  });
  it("prefers the amount kind of the need", () => {
    const list = [{ title: "Milch Alpha" }, { title: "Milch 1 l" }];
    expect(matchProducts("Milch", list, 3, { unit: "ml" })[0].product.title).toBe("Milch 1 l");
    const own = [
      { title: "Milch Alpha", amount: "per l" },
      { title: "Milch Beta", amount: "400 g" },
    ];
    expect(matchProducts("Milch", own, 3, { unit: "ml" })[0].product.title).toBe("Milch Alpha");
  });
  it("returns the caller's own product objects", () => {
    const p = { title: "Zwiebeln", id: 7 };
    expect(matchProducts("Zwiebeln", [p])[0].product).toBe(p);
  });
});
