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
  it("a free stem keeps the plain cut, a bound one shares the middle", () => {
    expect(splitTitleOr("Sonnenblumen- oder Traubenkernöl")).toContain("Sonnenblumenöl");
    expect(splitTitleOr("Sonnenblumen- oder Kürbiskernöl")).toContain("Sonnenblumenöl");
    expect(splitTitleOr("Sonnenblumen- oder Kürbiskernöl")).not.toContain("Sonnenblumenkernöl");
    expect(splitTitleOr("Macadamia- oder Walnussöl")).toContain("Macadamiaöl");
    expect(splitTitleOr("Sonnenblumen-, Trauben- oder Kürbiskernöl")).toEqual([
      "Sonnenblumenöl",
      "Traubenkernöl",
      "Kürbiskernöl",
    ]);
    expect(splitTitleOr("Hasel- oder Walnussöl")).toContain("Haselnussöl");
  });
  it("a retailer title shares the middle of a long front, exact parts", () => {
    expect(splitTitleOr("Trauben- oder Kürbiskernöl")).toEqual(["Traubenkernöl", "Kürbiskernöl"]);
    expect(splitTitleOr("Kürbis- oder Traubenkernöl")).toEqual(["Kürbiskernöl", "Traubenkernöl"]);
    expect(splitTitleOr("Rot- oder Weißweinessig")).toEqual(["Rotweinessig", "Weißweinessig"]);
    expect(splitTitleOr("Pekan- oder Walnussöl")).toEqual(["Pekannussöl", "Walnussöl"]);
  });
  it("a bound stem without a shared middle gives no part, a free one keeps the plain cut", () => {
    expect(splitTitleOr("Trauben- oder Walnussöl")).toEqual(["Walnussöl"]);
    expect(splitTitleOr("Erd- oder Sonnenblumenöl")).toEqual(["Sonnenblumenöl"]);
    expect(splitTitleOr("Hasel- oder Mandelmehl")).toEqual(["Mandelmehl"]);
    expect(splitTitleOr("Hasel- oder Mandelmilch")).toEqual(["Mandelmilch"]);
    expect(splitTitleOr("Erd- oder Mandelbutter")).toEqual(["Mandelbutter"]);
    expect(splitTitleOr("Wal- oder Pinienkerne")).toEqual(["Pinienkerne"]);
    expect(splitTitleOr("Trauben- oder Weizenmehl")).toEqual(["Weizenmehl"]);
    expect(splitTitleOr("Erd- oder Mandelpaste")).toEqual(["Mandelpaste"]);
    expect(splitTitleOr("Hasel- oder Kokosflocken")).toEqual(["Kokosflocken"]);
    expect(splitTitleOr("Hasel- oder Mandelsirup")).toEqual(["Mandelsirup"]);
    expect(splitTitleOr("Hasel- oder Mandelpulver")).toEqual(["Mandelpulver"]);
    expect(splitTitleOr("Erd- oder Walnussbutter")).toEqual(["Erdnussbutter", "Walnussbutter"]);
    expect(splitTitleOr("Sonnenblumen- oder Kürbiskernöl")).toEqual(["Sonnenblumenöl", "Kürbiskernöl"]);
    expect(splitTitleOr("Oliven- oder Sonnenblumenöl")).toEqual(["Sonnenblumenöl"]);
  });
  it("a bound stem beside a head that needs no middle keeps its plain cut", () => {
    expect(splitTitleOr("Rot- oder Weißkohl")).toEqual(["Rotkohl", "Weißkohl"]);
    expect(splitTitleOr("Weiß- oder Rotkohl")).toEqual(["Weißkohl", "Rotkohl"]);
    expect(splitTitleOr("Trauben- oder Apfelsaft")).toEqual(["Traubensaft", "Apfelsaft"]);
    expect(splitTitleOr("Trauben- oder Rohrzucker")).toEqual(["Traubenzucker", "Rohrzucker"]);
    expect(splitTitleOr("Weiß- oder Graubrot")).toEqual(["Weißbrot", "Graubrot"]);
    expect(splitTitleOr("Hasel- oder Walnüsse")).toEqual(["Haselnüsse", "Walnüsse"]);
    expect(splitTitleOr("Rot- oder Weißwein")).toEqual(["Rotwein", "Weißwein"]);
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

describe("what holds for the whole title holds for every part", () => {
  it("a non-food word anywhere rejects every part", () => {
    expect(hit("Limetten", "Duschgel Zitrone oder Limette")).toBe(false);
    expect(hit("Zitrone", "Duschgel Zitrone oder Limette")).toBe(false);
  });
  it("a processed word behind the last part counts for all parts", () => {
    expect(hit("Lachs", "Lachs oder Forelle geräuchert")).toBe(false);
    expect(hit("Tomaten", "Tomaten oder Paprika getrocknet")).toBe(false);
    expect(hit("Hähnchenbrust", "Hähnchenbrust oder Putenbrust paniert")).toBe(false);
  });
  it("the plain offer still meets", () => {
    expect(hit("Lachs", "Lachs oder Forelle")).toBe(true);
    expect(hit("Tomaten", "Tomaten oder Paprika")).toBe(true);
  });
});

describe("a stem is not completed with a middle component", () => {
  it("Weizen- oder Dinkelvollkornmehl is no plain Mehl", () => {
    expect(hit("Mehl", "Weizen- oder Dinkelvollkornmehl")).toBe(false);
    expect(hit("Mehl", "Roggen- oder Dinkelvollkornmehl")).toBe(false);
  });
  it("Weizen- oder Roggenmehl keeps Weizenmehl", () => {
    expect(hit("Mehl", "Weizen- oder Roggenmehl")).toBe(true);
  });
});

describe("a part of kind words takes the noun of its neighbour", () => {
  it("noun in front", () => {
    expect(hit("gelbe Paprika", "Paprika rot oder gelb")).toBe(true);
    expect(hit("festkochende Kartoffeln", "Kartoffeln mehligkochend oder festkochend")).toBe(true);
    expect(hit("Trauben dunkel", "Trauben hell oder dunkel")).toBe(true);
  });
  it("noun behind", () => {
    expect(hit("gelbe Paprika", "rote oder gelbe Paprika")).toBe(true);
  });
  it("the kind of the other part stays out", () => {
    expect(hit("grüne Paprika", "Paprika rot oder gelb")).toBe(false);
  });
});

describe("every way to write an elided stem", () => {
  const titles = ["Zimt-, Mohn- oder Rumstollen", "Zimt-/Rumstollen oder Mohnstollen"];
  it.each(titles)("%s is no Zimt but a Stollen", (title) => {
    expect(hit("Zimt", title)).toBe(false);
    expect(hit("Stollen", title)).toBe(true);
  });
  it("und is no oder: a mixed product is not offered as its parts", () => {
    expect(hit("Rinderhackfleisch", "Rinder- und Schweinehackfleisch")).toBe(false);
    expect(splitTitleOr("Rinder- und Schweinehackfleisch")).toEqual([]);
    expect(splitTitleOr("Obst- und Gemüsesaft")).toEqual([]);
    expect(hit("Gemüsesaft", "Obst- und Gemüsesaft")).toBe(true);
  });
  it("a title without a stem is not split at und or a slash", () => {
    expect(splitTitleOr("Spaghetti und Soße")).toEqual([]);
    expect(splitTitleOr("Zimt/Rum")).toEqual([]);
  });
});

describe("a qualifier in front of the first part holds for every part", () => {
  it("processed or smoked in front", () => {
    expect(hit("Forelle", "Geräucherter Lachs oder Forelle")).toBe(false);
    expect(hit("Putenschnitzel", "Panierte Hähnchen- oder Putenschnitzel")).toBe(false);
    expect(hit("Lachsfilet", "Geräucherte Forellen- oder Lachsfilets")).toBe(false);
  });
  it("the item that names the quality meets it", () => {
    expect(hit("geräucherter Lachs", "Geräucherter Lachs oder Forelle")).toBe(true);
  });
});

describe("a stem is completed only where the cut is certain", () => {
  it("a short middle component is not skipped", () => {
    expect(splitTitleOr("Schweine- oder Rinderhackfleisch")).toEqual(["Schweinehackfleisch", "Rinderhackfleisch"]);
    expect(hit("Schweinefleisch", "Schweine- oder Rinderhackfleisch")).toBe(false);
    expect(hit("Hähnchenfilet", "Hähnchen- oder Putenbrustfilet")).toBe(false);
    expect(splitTitleOr("Hähnchen- oder Putenbrustfilet")).toEqual(["Putenbrustfilet"]);
  });
  it("a stem longer than the first component of the next word is completed", () => {
    expect(hit("Putenschnitzel", "Hähnchen- oder Putenschnitzel")).toBe(true);
    expect(hit("Hähnchenschnitzel", "Hähnchen- oder Putenschnitzel")).toBe(true);
    expect(hit("Rapsöl", "Sonnenblumen- oder Rapsöl")).toBe(true);
  });
  it("makes no junk text", () => {
    expect(splitTitleOr("Zimt- oder Rumstollen")).toEqual(["Zimtstollen", "Rumstollen"]);
  });
});

describe("a part in the cans aisle makes the offer no fresh one", () => {
  it("Tomaten, Pizzasauce oder Tomatenmark is no offer of tomatoes", () => {
    expect(hit("Tomaten", "Tomaten, Pizzasauce oder Tomatenmark")).toBe(false);
    expect(hit("Tomatenmark", "Tomaten, Pizzasauce oder Tomatenmark")).toBe(false);
  });
});

describe("a one-word last part behind a longer first part is a variant of its product", () => {
  it("is no bare fruit", () => {
    expect(splitTitleOr("Fruchtquark Apfel oder Banane")).toEqual(["Fruchtquark Apfel", "Fruchtquark Banane"]);
    expect(hit("Bananen", "Fruchtquark Apfel oder Banane")).toBe(false);
    expect(hit("Äpfel", "Fruchtquark Apfel oder Banane")).toBe(false);
  });
  it("an adjective in front is no product head", () => {
    const kind = (w: string): boolean => w.toLowerCase() === "rot";
    expect(splitTitleOr("Rote Linsen oder Kichererbsen", kind)).toEqual(["Rote Linsen", "Kichererbsen"]);
    expect(hit("Kichererbsen", "Rote Linsen oder Kichererbsen")).toBe(true);
  });
  it("two plain fruits stay both offered", () => {
    expect(hit("Birnen", "Pfirsiche oder Birnen")).toBe(true);
  });
});

describe("the head of the first longer part leads a one-word last part", () => {
  const split = (t: string): string[] => splitTitleOr(t, (w) => ["rot", "gelb"].includes(w.toLowerCase()));
  it("a qualifier in front of the head is skipped", () => {
    expect(split("Bio Fruchtquark Apfel oder Banane")).toEqual(["Bio Fruchtquark Apfel", "Fruchtquark Banane"]);
    expect(hit("Bananen", "Bio Fruchtquark Apfel oder Banane")).toBe(false);
  });
  it("a head ending in e counts", () => {
    expect(split("Frischkäse Kräuter oder Paprika")).toEqual(["Frischkäse Kräuter", "Frischkäse Paprika"]);
    expect(split("Smoothie Mango oder Banane")).toEqual(["Smoothie Mango", "Smoothie Banane"]);
  });
  it("a size behind the last part does not make it longer", () => {
    expect(split("Fruchtquark Apfel oder Banane 150 g")).toEqual(["Fruchtquark Apfel", "Fruchtquark Banane 150 g"]);
    expect(hit("Bananen", "Fruchtquark Apfel oder Banane 150 g")).toBe(false);
  });
  it("every later one-word part gets the head", () => {
    expect(split("Fruchtquark Apfel oder Banane oder Kirsch")).toEqual([
      "Fruchtquark Apfel",
      "Fruchtquark Banane",
      "Fruchtquark Kirsch",
    ]);
  });
  it("a plain pair with only a qualifier stays two fruits", () => {
    expect(split("Bio Apfel oder Banane")).toEqual(["Bio Apfel", "Banane"]);
  });
});
