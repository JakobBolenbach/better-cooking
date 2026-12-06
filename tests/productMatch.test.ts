// Self-written product titles; no real retailer data. The rule: when in doubt, different (src/productMatch.ts).
import { describe, expect, it } from "vitest";
import {
  MAX_PER_STORE,
  matchPerStore,
  matchPerStorePrepared,
  matchPrepared,
  matchProducts,
  prepareCatalog,
  prepareItem,
  prepareProduct,
  scoreProduct,
} from "../src/productMatch";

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
  ["Öl", "Rapsöl 1 l"],
  ["Eier", "Eier Bodenhaltung 10 Stück"],
  ["Kartoffeln", "Kartoffeln vorwiegend festkochend 2,5 kg"],
  ["Süßkartoffeln", "Süßkartoffeln 500 g"],
  ["Frühlingszwiebeln", "Frühlingszwiebeln 1 Bund"],
  ["Puderzucker", "Puderzucker 500 g"],
  ["Saure Sahne", "Saure Sahne 10% 200 g"],
  ["Tomaten", "Tomaten 500 g"],
];

// [item, product title]
const MATCH_MORE: [string, string][] = [
  ["frische Hefe", "Frische Hefe 42 g"],
  ["frische Hefe", "Frischhefe 42 g"],
  ["frischer Ingwer", "Ingwer frisch 100 g"],
  ["frischer Ingwer", "Ingwer"],
  ["Mehl", "Weizenmehl Type 550 backstark"],
  ["Mehl", "Mehl zum Backen 1 kg"],
];

const SORT_YES: [string, string][] = [
  ["Hefe", "Frischbackhefe 42 g"],
  ["Hefe", "Frischhefe Würfel 42 g"],
  ["Hefe", "Würfelhefe 42 g"],
  ["frische Hefe", "Frischbackhefe 42 g"],
  ["Zucker", "Raffinade Zucker 1 kg"],
  ["Zucker", "Raffinadezucker 1 kg"],
];
const SORT_NO: [string, string][] = [
  ["Hefe", "Hefe Weissbier 0,5 l"],
  ["Hefe", "Weissbier Hefe 0,5 l"],
  ["Hefe", "Trockenbackhefe 7 g"],
  ["Hefe", "Backhefe trocken 7 g"],
  ["frische Hefe", "Trockenbackhefe 7 g"],
  ["Zucker", "Puderzucker 500 g"],
  ["Zucker", "Vanillinzucker 8 g"],
  ["Zucker", "Hagelzucker 250 g"],
];

const NO_MATCH: [string, string][] = [
  ["Mehl", "Dinkelmehl Type 630"],
  ["Mehl", "Roggenmehl Type 997"],
  ["Mehl", "Vollkornmehl 1 kg"],
  ["Mehl", "Buchweizenmehl 500 g"],
  ["Mehl", "Paniermehl 400 g"],
  ["Zucker", "Traubenzucker 100 g"],
  ["Zucker", "Hagelzucker 250 g"],
  ["Zucker", "Kandiszucker 500 g"],
  ["Butter", "Bärlauchbutter 125 g"],
  ["Trockenhefe", "Hefe 42 g"],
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
  // A compound whose beginning names another thing, and short items against unrelated words (the critic's pairs).
  ["Lauch", "Knoblauch 3 Stück"],
  ["Zwiebeln", "Lauchzwiebeln 1 Bund"],
  ["Zwiebeln", "Frühlingszwiebeln 1 Bund"],
  ["Kartoffeln", "Süßkartoffeln 500 g"],
  ["Zucker", "Puderzucker 500 g"],
  ["Zucker", "Gelierzucker 1:1 500 g"],
  ["Zucker", "Vanillezucker 8 g"],
  ["Eier", "Grießbrei 500 g"],
  ["Eier", "Kartoffelbrei 400 g"],
  ["Kartoffeln", "Kartoffelbrei 400 g"],
  ["Sahne", "Saure Sahne 200 g"],
  ["Tomaten", "Tomaten stückig 400 g"],
  ["Tomaten", "Geschälte Tomaten 400 g"],
  ["Milch", "Kondensmilch 400 g"],
  ["Milch", "Katzenmilch 200 ml"],
  ["Melone", "Wassermelone 2 kg"],
  ["Zucker", "Fruchtzucker 500 g"],
  ["Öl", "Sesamöl 250 ml"],
  ["Käse", "Käsekuchen 500 g"],
];

// A free word right before the head is a compound prefix; a sort of the item stays a match (the whole prefix must be a sort).
const SPACED_NO: [string, string][] = [
  ["Mehl", "Dinkel-Mehl Type 630"],
  ["Mehl", "Roggen Mehl"],
  ["Mehl", "Weizenvollkornmehl 1 kg"],
  ["Mehl", "Weizenvollkorn Mehl 1 kg"],
  ["Zucker", "Trauben-Zucker 100 g"],
  ["Butter", "Kräuter-Butter 100 g"],
  ["Butter", "Kräuter Butter 100 g"],
  ["Käse", "Schaf Käse 200 g"],
];
const SPACED_YES: [string, string][] = [
  ["Mehl", "Weizen Mehl Type 405"],
  ["Mehl", "Weizen-Mehl 1 kg"],
  ["Zucker", "Kristall-Zucker 1 kg"],
  ["Zwiebeln", "Gemüse Zwiebeln 2 kg"],
  ["Kartoffeln", "Festkochende Kartoffeln 2 kg"],
  ["Eier", "Freiland Eier 10 Stück"],
  ["Butter", "Deutsche Butter 250 g"],
  ["Rote Zwiebeln", "Rote Zwiebeln 500 g"],
];

describe("free words before the head", () => {
  it.each(SPACED_NO)("%s does not meet %s", (item, title) => {
    expect(hit(item, title)).toBe(false);
  });
  it.each(SPACED_YES)("%s meets %s", (item, title) => {
    expect(hit(item, title)).toBe(true);
  });
});

describe("matches", () => {
  it.each(MATCH)("%s meets %s", (item, title) => {
    expect(hit(item, title)).toBe(true);
  });
});

describe("an extra word the page leaves out", () => {
  const water = { title: "Naturell", brand: "SilberQuelle", extra: "Mineralwasser" };
  it("is read like a word of the title, and without it the item finds nothing", () => {
    expect(matchProducts("Mineralwasser", [water], 1)).toHaveLength(1);
    expect(matchProducts("Mineralwasser", [{ title: "Naturell", brand: "SilberQuelle" }], 1)).toHaveLength(0);
  });
  it("makes no other item match (a cola, a beer) and leaves the title as it was", () => {
    expect(matchProducts("Cola", [water], 1)).toHaveLength(0);
    expect(matchProducts("Bier", [water], 1)).toHaveLength(0);
    expect(matchProducts("Mineralwasser", [water], 1)[0].product.title).toBe("Naturell");
  });
});

describe("marketing words and free adjectives", () => {
  it.each(MATCH_MORE)("%s meets %s", (item, title) => {
    expect(hit(item, title)).toBe(true);
  });
});

describe("sorts of short and plain heads (yeast, sugar)", () => {
  it.each(SORT_YES)("%s meets %s", (item, title) => {
    expect(hit(item, title)).toBe(true);
  });
  it.each(SORT_NO)("%s does not meet %s", (item, title) => {
    expect(hit(item, title)).toBe(false);
  });
});

describe("a packet of yeast is the dry bag", () => {
  it.each([
    "Frischbackhefe 42 g",
    "Würfelhefe 42 g",
    "Frischhefe 42 g",
    "Frische Hefe 42 g",
    "Hefe frisch 42 g",
    "Hefe 42 g",
    "Hefewürfel",
    "Bio Hefewürfel 2x42g",
  ])("Päckchen Hefe does not meet %s", (title) => {
    expect(hit("Hefe", title, undefined, "Päckchen")).toBe(false);
    expect(hit("Hefe", title, undefined, "Pck.")).toBe(false);
  });
  it("reads the amount column too", () => {
    const p = (amount: string) => prepareProduct({ title: "Hefe", amount });
    const bag = prepareItem("Hefe", "Päckchen");
    expect(scoreProduct(bag, p("42 g"))).toBeNull();
    expect(scoreProduct(bag, p("84 g"))).toBeNull();
    expect(scoreProduct(bag, p("7 g"))).not.toBeNull();
    expect(scoreProduct(bag, p("3 x 7 g"))).not.toBeNull();
  });
  it("Päckchen Hefe still meets the dry bag", () => {
    expect(hit("Hefe", "Hefe 7 g", undefined, "Päckchen")).toBe(true);
    expect(hit("Hefe", "Hefe 3 x 7 g", undefined, "Päckchen")).toBe(true);
  });
  it("a cube or no unit keeps the fresh yeast", () => {
    for (const title of ["Frischbackhefe 42 g", "Frische Hefe 42 g", "Hefe 42 g"]) {
      expect(hit("Hefe", title, undefined, "Würfel")).toBe(true);
      expect(hit("Hefe", title)).toBe(true);
    }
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

describe("the aisle guard compares the full aisle of the title", () => {
  it("keeps canned tomatoes from fresh ones, unless the item says so", () => {
    expect(prepareProduct({ title: "Tomaten Dose 400 g" }).aisle).not.toBe(prepareItem("Tomaten").aisle);
    expect(hit("Tomaten", "Tomaten Dose 400 g")).toBe(false);
    expect(hit("Tomaten", "Tomaten in der Dose")).toBe(false);
    expect(hit("Tomaten Dose", "Tomaten Dose 400 g")).toBe(true);
    expect(hit("Tomaten", "Tomaten 500 g")).toBe(true);
    expect(hit("Tomatensauce", "Tomatensauce Basilikum 400 g")).toBe(true);
  });
});

describe("the aisle guard against a product word that moves the title", () => {
  it.each([
    ["Milch", "Milch Schokolade 100 g"],
    ["Milch", "Vollmilch Schokolade 100 g"],
    ["Erdbeeren", "Erdbeer Joghurt 150 g"],
    ["Joghurt", "Joghurt Honig 500 g"],
    ["Joghurt", "Joghurt Erdbeere 500 g"],
  ])("%s does not meet %s", (item, title) => {
    expect(hit(item, title)).toBe(false);
  });
  it("lets a flavour word move the title", () => {
    expect(hit("Tomatensauce", "Tomatensauce Basilikum 400 g")).toBe(true);
    expect(hit("Käse", "Käse Kräuter 150 g")).toBe(true);
    expect(prepareProduct({ title: "Käse Kräuter" }).core).toBe("dairy");
  });
});

describe("free words before the head, kinds and neutral words", () => {
  it.each([
    ["rote Zwiebeln", "Milde rote Zwiebeln 1 kg"],
    ["rote Zwiebeln", "Spanische rote Zwiebeln 1 kg"],
    ["Eier", "Braune Eier Bodenhaltung 10 Stück"],
    ["Zwiebeln", "Roter Zwiebeln 1 kg"],
    ["Mehl", "Ja! Mehl 1 kg"],
    ["Zucker", "Gut & Günstig Zucker 1 kg"],
    ["Milch", "Milsani Milch 1,5% 1 l"],
    ["Milch 1,5%", "Fettarme Milch 1,5% 1 l"],
    ["Hackfleisch", "Gemischtes Hackfleisch 500 g"],
    ["Milch", "Haltbare Milch 1 l"],
    ["Eier", "Gut & Günstig Eier 10 Stück"],
  ])("%s meets %s", (item, title) => {
    expect(hit(item, title)).toBe(true);
  });
  it("still rejects a named sort behind a kind", () => {
    expect(hit("Mehl", "Rote Dinkel Mehl")).toBe(false);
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
  it("ranks the generic product first", () => {
    const top = matchProducts("Zwiebeln", products.slice(0, 4), 2);
    expect(top.map((m) => m.product.title)).toEqual([
      "Zwiebeln 1 kg",
      "Zwiebeln Bio 750 g",
      "Gemüsezwiebeln 2 kg",
      "Rote Zwiebeln 500 g",
    ]);
    expect(matchProducts("Zwiebeln", products.slice(0, 4), 1).map((m) => m.product.title)).toEqual([
      "Zwiebeln 1 kg",
      "Zwiebeln Bio 750 g",
      "Gemüsezwiebeln 2 kg",
    ]);
  });
  it("keeps the best score bands, a store without a match out", () => {
    const per = matchPerStore("Zwiebeln", products, 1);
    expect(per.get("a")?.map((m) => m.product.title)).toEqual([
      "Zwiebeln 1 kg",
      "Zwiebeln Bio 750 g",
      "Gemüsezwiebeln 2 kg",
    ]);
    expect(per.get("b")?.map((m) => m.product.title)).toEqual(["Zwiebeln im Netz"]);
    expect(per.has("c")).toBe(false);
  });
  it("does not cut a cheap generic product by a fine score difference", () => {
    // Scores 100, 92, 88 and 80: four levels, the last two one extra word apart; the cheap one must reach the price check.
    const list = [
      { title: "Zwiebeln 1 kg", price: 300 },
      { title: "Gemüsezwiebeln 2 kg", price: 400 },
      { title: "Rote Zwiebeln 500 g", price: 350 },
      { title: "Speisezwiebeln Premium 2 kg", price: 500 },
      { title: "Speisezwiebeln gelb 3 kg", price: 150 },
    ];
    const titles = matchProducts("Zwiebeln", list).map((m) => m.product.title);
    expect(titles).toContain("Speisezwiebeln gelb 3 kg");
    // Within a band the caller's compare decides, the cheapest first.
    const byPrice = matchProducts("Zwiebeln", list, 3, { compare: (a, b) => a.price - b.price }).map(
      (m) => m.product.price,
    );
    expect(byPrice.slice(0, 2)).toEqual([300, 400]);
    expect(byPrice.slice(2)).toEqual([150, 350, 500]);
  });
  it("never cuts equally good products, whatever their order (the cheapest must reach the price check)", () => {
    const titles = ["Zwiebeln 1 kg", "Zwiebeln 2 kg Netz", "Zwiebeln 500 g", "Zwiebeln Bio 1 kg"];
    for (const list of [titles, [...titles].reverse()]) {
      const top = matchProducts(
        "Zwiebeln",
        list.map((title) => ({ title })),
        1,
      );
      expect(top.map((m) => m.product.title).sort()).toEqual([...titles].sort());
    }
  });
  it("cuts a level above the cap by the caller's compare, the cheapest survives at the end of the catalog", () => {
    const list = Array.from({ length: 40 }, (_, i) => ({ title: `Zwiebeln ${i + 1} kg`, price: 100 - i }));
    const cheapest = list[39];
    const plain = matchProducts("Zwiebeln", list, 1);
    expect(plain).toHaveLength(MAX_PER_STORE);
    expect(plain.some((m) => m.product === cheapest)).toBe(false);
    const sorted = matchProducts("Zwiebeln", list, 1, { compare: (a, b) => a.price - b.price });
    expect(sorted).toHaveLength(MAX_PER_STORE);
    expect(sorted[0].product).toBe(cheapest);
    const per = matchPerStore(
      "Zwiebeln",
      list.map((p) => ({ ...p, store: "a" })),
      1,
      { compare: (a, b) => a.price - b.price },
    );
    expect(per.get("a")?.[0].product.price).toBe(61);
  });
  it("matches a prepared catalog like the plain products", () => {
    const catalog = prepareCatalog(products);
    expect(
      matchPrepared(
        "Zwiebeln",
        catalog.filter((e) => e.product.store === "a"),
      ).map((m) => m.product.title),
    ).toEqual(
      matchProducts(
        "Zwiebeln",
        products.filter((p) => p.store === "a"),
      ).map((m) => m.product.title),
    );
    expect([...matchPerStorePrepared("Zwiebeln", catalog).keys()]).toEqual(["a", "b"]);
  });
  it("matches 30 items against 4 stores of 1500 titles in reasonable time", () => {
    const stems = ["Zwiebel", "Tomate", "Mehl", "Butter", "Milch", "Apfel", "Nudeln", "Reis", "Käse", "Joghurt"];
    const kinds = ["Alpha", "Beta", "Gamma", "Delta", "Omega", "Sigma", "Lambda", "Kappa", "Theta", "Zeta"];
    const catalog = prepareCatalog(
      Array.from({ length: 1500 }, (_, i) => ({
        title: `${kinds[i % 10]}${i} ${stems[Math.floor(i / 10) % 10]}n ${100 + i} g`,
        store: `s${i % 4}`,
      })),
    );
    const t = Date.now();
    for (let n = 0; n < 30; n++) matchPerStorePrepared(`${stems[n % 10]}n`, catalog);
    expect(Date.now() - t).toBeLessThan(3000);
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
