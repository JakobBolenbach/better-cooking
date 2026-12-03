// Self-written lines and product titles. One-way aliases of the matcher (src/productAlias.ts): the shelf name is met exactly.
import { describe, expect, it } from "vitest";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";

const hit = (item: string, title: string, unit?: string): boolean =>
  scoreProduct(prepareItem(item, unit), prepareProduct({ title })) !== null;

describe("aliases: the same product under another name", () => {
  const MATCH: [string, string][] = [
    ["Parmesan", "Parmigiano Reggiano 200 g"],
    ["Parmesan, gerieben", "Parmigiano Reggiano DOP gerieben"],
    ["Trockenhefe", "Trockenbackhefe 7 g"],
    ["Backkakao", "Kakaopulver 125 g"],
    ["Semmelbrösel", "Paniermehl 400 g"],
    ["Hähnchenbrustfleisch", "Hähnchenbrust 500 g"],
    ["Hähnchenbrustfleisch", "Hähnchenbrustfilet 400 g"],
    ["Olivenöl extra vergine", "Natives Olivenöl extra 0,5 l"],
    ["Fior di Latte", "Mozzarella 125 g"],
    ["Fior di Latte", "Mini Mozzarella Kugeln 150 g"],
    ["Fior di Latte", "Mozzarella Fior di Latte 125 g"],
    ["Backkakao", "Backkakao stark entölt 125 g"],
  ];
  it.each(MATCH)("%s meets %s", (item, title) => expect(hit(item, title)).toBe(true));

  const NOT: [string, string][] = [
    ["Backkakao", "Trinkkakaopulver 400 g"],
    ["Backkakao", "Kakaopulver Instant Trinkschokolade"],
    ["Fior di Latte", "Büffelmozzarella 125 g"],
    ["Fior di Latte", "Mozzarella Sticks paniert"],
    ["Parmesan", "Parmigiano Reggiano Chips"],
    ["Parmesan", "Reggiano Wurst"],
    ["Trockenhefe", "Hefe Weissbier"],
    ["Trockenhefe", "Frischbackhefe"],
    ["Semmelbrösel", "Paniermehlbrot"],
    ["Hähnchenbrustfleisch", "Hähnchen-Ofenschale"],
    ["Fior di Latte", "Mozzarella di Bufala Campana DOP 125 g"],
    ["Fior di Latte", "Büffel Mozzarella 125 g"],
    ["Fior di Latte", "Mozzarella gerieben 200 g"],
    ["Fior di Latte", "Pizza Mozzarella 150 g"],
    ["Backkakao", "Instant Kakaopulver 400 g"],
    ["Backkakao", "Trink Kakaopulver 400 g"],
    ["Backkakao", "Kakaopulver leicht löslich 400 g"],
    ["Semmelbrösel", "Panko Paniermehl 200 g"],
    ["Fior di Latte", "Reibekäse Mozzarella 200 g"],
    ["Fior di Latte", "Mozzarella Pizzakäse 200 g"],
    ["Fior di Latte", "Mozzarella geraspelt 200 g"],
    ["Fior di Latte", "Mozzarella Scheiben 150 g"],
    ["Fior di Latte", "Mozzarella am Block 1 kg"],
    ["Fior di Latte", "Mozzarella Stange 1 kg"],
    ["Fior di Latte", "Mozzarella gewürfelt 200 g"],
    ["Backkakao", "Kakaopulver für Trinkschokolade 400 g"],
    ["Fior di Latte", "Mozzarella Fior di Latte gerieben 200 g"],
    ["Fior di Latte", "Fior di Latte Scheiben 150 g"],
    ["Fior di Latte", "Fior di Latte Pizza 250 g"],
    ["Fior di Latte", "Mozzarella light 150 g"],
    ["Fior di Latte", "Mozzarella laktosefrei 125 g"],
    ["Backkakao", "Kakaopulver gezuckert 400 g"],
    ["Backkakao", "Kakaopulver mit Zucker 400 g"],
    ["Backkakao", "Kakaopulver für Kakaogetränke 400 g"],
    ["Semmelbrösel", "Pankomehl Paniermehl 200 g"],
    ["Geflügelfond", "Fischfond 400 ml"],
    ["Olivenöl extra vergine", "Sonnenblumenöl extra"],
    ["Olivenöl extra vergine", "Olivenöl mild"],
  ];
  it.each(NOT)("%s does not meet %s", (item, title) => expect(hit(item, title)).toBe(false));

  it("the alias works one way only: the shelf name does not take the recipe name", () => {
    expect(hit("Paniermehl", "Semmelbrösel 400 g")).toBe(false);
    expect(hit("Kakaopulver", "Backkakao")).toBe(false);
  });

  it("an item without an alias has no variants", () => {
    expect(prepareItem("Mehl").variants).toBeUndefined();
  });
});

describe("kokosnussmilch is a can", () => {
  it("meets a can of coconut milk", () => {
    expect(hit("Kokosnussmilch", "Kokosnussmilch Dose 400 ml")).toBe(true);
  });
});
