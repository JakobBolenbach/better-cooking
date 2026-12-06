// Self-written lines and product titles. Substitutes of the matcher (src/productSubstitute.ts): a real match always wins, a substitute
// is marked, and the veto words keep another product out.
import { describe, expect, it } from "vitest";
import { prepareCatalog, prepareItem, type MatchProduct } from "../src/productMatch";
import { matchSubstituting } from "../src/productSubstitute";

const find = (item: string, titles: string[], alts: string[] = []) => {
  const ready = prepareCatalog<MatchProduct>(titles.map((title) => ({ title })));
  const names = [item, ...alts].map((n) => prepareItem(n));
  const r = matchSubstituting(names, ready, {}, 3);
  return { titles: r.auto.map((m) => m.product.title), substitute: r.substitute };
};

describe("table substitutes", () => {
  it.each([
    ["Vanillezucker", "Vanillinzucker 8 g"],
    ["Magerquark", "Speisequark Magerstufe 500 g"],
  ])("%s is priced with %s, marked", (item, title) => {
    expect(find(item, [title])).toEqual({ titles: [title], substitute: true });
  });

  it.each([
    ["Geflügelfond", "Fond 400 ml"],
    ["Rinderfond", "Fond 400 ml"],
    ["Geflügelfond", "Fischfond 400 ml"],
    ["Geflügelfond", "Gemüsefond 400 ml"],
    ["Geflügelfond", "Fond Fisch 400 ml"],
    ["Geflügelfond", "Kalbsfond 400 ml"],
    ["Geflügelfond", "Wildfond 400 ml"],
    ["Vanillezucker", "Zucker 1 kg"],
    ["Vanillezucker", "Vanillinzucker Pudding"],
    ["Magerquark", "Speisequark 40 % 500 g"],
    ["Magerquark", "Speisequark Magerstufe Erdbeer 500 g"],
  ])("%s is not priced with %s", (item, title) => {
    expect(find(item, [title]).titles).toEqual([]);
  });

  it("a real match wins, the substitute is not even named", () => {
    expect(find("Magerquark", ["Speisequark Magerstufe 500 g", "Magerquark 250 g"])).toEqual({
      titles: ["Magerquark 250 g"],
      substitute: false,
    });
    expect(find("Vanillezucker", ["Vanillinzucker 8 g", "Bourbon Vanillezucker 8 g"]).substitute).toBe(false);
  });

  it("a real product of an alternative name wins over a substitute of the main name", () => {
    const r = find("Magerquark", ["Speisequark Magerstufe 500 g", "Skyr 450 g"], ["Skyr"]);
    expect(r).toEqual({ titles: ["Skyr 450 g"], substitute: false });
  });
  it("a real product that cannot price the need does not count: the substitute is tried", () => {
    const ready = prepareCatalog<MatchProduct>([
      { title: "Magerquark 1 Stück" },
      { title: "Speisequark Magerstufe 500 g" },
    ]);
    const r = matchSubstituting([prepareItem("Magerquark")], ready, {}, 3, (p) => !p.title.includes("Stück"));
    expect([r.auto.map((m) => m.product.title), r.substitute]).toEqual([["Speisequark Magerstufe 500 g"], true]);
  });
  it("a real product none of which is usable is the last resort, as before", () => {
    const ready = prepareCatalog<MatchProduct>([{ title: "Magerquark 1 Stück" }]);
    const r = matchSubstituting([prepareItem("Magerquark")], ready, {}, 3, () => false);
    expect([r.auto.length, r.substitute]).toEqual([1, false]);
  });
});

describe("variants", () => {
  it("a light or lactose-free product prices the plain name, marked", () => {
    expect(find("Joghurt", ["Joghurt light 500 g"])).toEqual({ titles: ["Joghurt light 500 g"], substitute: true });
    expect(find("Frischkäse", ["Frischkäse laktosefrei 200 g"]).substitute).toBe(true);
  });
  it("a real product far below the variant in score is not pushed out by it", () => {
    const titles = ["Joghurt light 500 g", "Joghurt mild cremig fruchtig aromatisch lecker 500 g"];
    const ready = prepareCatalog<MatchProduct>(titles.map((title) => ({ title })));
    const r = matchSubstituting([prepareItem("Joghurt")], ready, {}, 1);
    expect(r.substitute).toBe(false);
    expect(r.auto.map((m) => m.product.title)).toEqual([titles[1]]);
  });
  it("is dropped as soon as the plain product exists", () => {
    expect(find("Joghurt", ["Joghurt light 500 g", "Joghurt 500 g"])).toEqual({
      titles: ["Joghurt 500 g"],
      substitute: false,
    });
  });
  it("is no substitute when the name asks for it", () => {
    expect(find("Joghurt light", ["Joghurt light 500 g"]).substitute).toBe(false);
    expect(find("Frischkäse laktosefrei", ["Frischkäse laktosefrei 200 g"]).substitute).toBe(false);
  });
  it("a red onion prices an onion only when no plain onion exists", () => {
    expect(find("Zwiebel", ["Rote Zwiebeln 500 g"])).toEqual({ titles: ["Rote Zwiebeln 500 g"], substitute: true });
    expect(find("Zwiebeln", ["Rote Zwiebeln 500 g", "Zwiebeln 1 kg"])).toEqual({
      titles: ["Zwiebeln 1 kg"],
      substitute: false,
    });
    expect(find("Rote Zwiebel", ["Rote Zwiebeln 500 g"]).substitute).toBe(false);
  });
  it("a red product of another name is no substitute", () => {
    expect(find("Paprika", ["Rote Paprika 500 g"]).substitute).toBe(false);
  });
});

describe("a light name (issue #363)", () => {
  it("a full-fat product prices the line, marked as an estimate", () => {
    expect(find("Light Feta", ["Feta 200 g"])).toEqual({ titles: ["Feta 200 g"], substitute: true });
    expect(find("Feta light", ["Feta 200 g"]).substitute).toBe(true);
    expect(find("Joghurt light", ["Joghurt mild 500 g"]).substitute).toBe(true);
  });
  it("a light product wins over the full-fat one and is a real match", () => {
    const r = find("Light Feta", ["Feta 200 g", "Feta light 200 g"]);
    expect(r).toEqual({ titles: ["Feta light 200 g"], substitute: false });
  });
  it("a light product of an alternative name wins over the full-fat product of the main name", () => {
    expect(find("Light Feta", ["Feta 200 g", "Hirtenkäse light 200 g"], ["Light Hirtenkäse"]).substitute).toBe(false);
  });
  it("a different product with the other words missing is no match", () => {
    expect(find("Light Feta", ["Joghurt 500 g"]).titles).toEqual([]);
    expect(find("Light Cola", ["Feta 200 g"]).titles).toEqual([]);
  });
  it("a lone light word keeps the line unmatched", () => {
    expect(find("light", ["Feta 200 g"]).titles).toEqual([]);
  });
  it("a line that does not say light is not touched", () => {
    expect(find("Feta", ["Feta 200 g"]).substitute).toBe(false);
  });
  it("a product with another variant word stays a substitute of the plain name only", () => {
    expect(find("Light Feta", ["Feta laktosefrei 200 g"])).toEqual({
      titles: ["Feta laktosefrei 200 g"],
      substitute: true,
    });
  });
});

describe("light and leicht are one marker (issue #363)", () => {
  it("leichter Frischkäse is priced by the full-fat product, marked", () => {
    expect(find("leichter Frischkäse", ["Frischkäse 200 g"])).toEqual({
      titles: ["Frischkäse 200 g"],
      substitute: true,
    });
  });
  it("leichter Frischkäse finds a light product, whichever way it is written, before the full-fat one", () => {
    for (const light of ["Frischkäse light 200 g", "Frischkäse leicht 200 g", "Leichter Frischkäse 200 g"])
      expect(find("leichter Frischkäse", ["Frischkäse 200 g", light])).toEqual({ titles: [light], substitute: false });
  });
  it("Light X meets a product X leicht, and a cheaper full-fat product does not win", () => {
    expect(find("Light Frischkäse", ["Frischkäse 100 g", "Frischkäse leicht 200 g"])).toEqual({
      titles: ["Frischkäse leicht 200 g"],
      substitute: false,
    });
  });
  it("a product that says light prices a name that says leicht, as a real match", () => {
    expect(find("Frischkäse leicht", ["Frischkäse 200 g", "Frischkäse light 200 g"]).substitute).toBe(false);
  });
  it("a product that says leicht is a substitute for the plain name, but not when it means easily soluble", () => {
    expect(find("Frischkäse", ["Frischkäse leicht 200 g"]).substitute).toBe(true);
    expect(find("Backkakao", ["Kakaopulver leicht löslich 400 g"]).substitute).toBe(false);
  });
  it("Light X meets Leichter X as a real match, and a cheaper full-fat product does not win", () => {
    expect(find("Light Frischkäse", ["Frischkäse 100 g", "Leichter Frischkäse 200 g"])).toEqual({
      titles: ["Leichter Frischkäse 200 g"],
      substitute: false,
    });
    expect(find("Frischkäse leicht", ["Frischkäse 100 g", "Light Frischkäse 200 g"]).substitute).toBe(false);
  });
  it("leicht is no fat marker for mineral water, salted or smoked products", () => {
    expect(find("Mineralwasser", ["Mineralwasser leicht 1 l", "Mineralwasser medium 1 l"]).titles).toHaveLength(2);
    expect(find("Mineralwasser", ["Mineralwasser leicht 1 l"]).substitute).toBe(false);
    expect(find("Butter", ["Butter leicht gesalzen 250 g"]).substitute).toBe(false);
    expect(find("Lachs", ["Lachs leicht geräuchert 100 g"]).substitute).toBe(false);
  });
  it("a line that says leicht before gesalzen or geräuchert meets the same product title as a real match", () => {
    expect(find("Butter leicht gesalzen", ["Butter leicht gesalzen 250 g"])).toEqual({
      titles: ["Butter leicht gesalzen 250 g"],
      substitute: false,
    });
    expect(find("Lachs, leicht geräuchert", ["Lachs leicht geräuchert 100 g"])).toEqual({
      titles: ["Lachs leicht geräuchert 100 g"],
      substitute: false,
    });
  });
  it("a light line without a light product keeps the alias readings of its plain name", () => {
    expect(find("Light Parmesan", ["Parmigiano Reggiano 200 g"])).toEqual({
      titles: ["Parmigiano Reggiano 200 g"],
      substitute: true,
    });
  });
});
