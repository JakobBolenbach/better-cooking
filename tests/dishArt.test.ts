// Which kind of dish a recipe is, and the built-in illustration of each kind (ADR 0013, #267).
import { describe, expect, it } from "vitest";
import { DISH_CATEGORIES, dishCategory, type DishCategory } from "../src/dishCategory";
import { dishCover, dishSvg } from "../src/dishArt";

const kind = (title: string, category?: string, ingredients?: string[]) =>
  dishCategory({ title, category, ingredients });

describe("dishCategory", () => {
  it.each<[string, DishCategory]>([
    ["Tomatensuppe", "soup"],
    ["Pumpkin soup", "soup"],
    ["Spaghetti Carbonara", "pasta"],
    ["Rahmnudeln mit Pilzen", "pasta"],
    ["Griechischer Salat", "salad"],
    ["Apfelkuchen", "baking"],
    ["Blueberry muffins", "baking"],
    ["Sauerteigbrot", "bread"],
    ["Pizza Margherita", "bread"],
    ["Lachs aus dem Ofen", "fish"],
    ["Fish and chips", "fish"],
    ["Rindersteak mit Pfeffersoße", "meat"],
    ["Roast chicken", "meat"],
    ["Ofengemüse", "vegetables"],
    ["Linsenpfanne", "vegetables"],
    ["Schokoladenpudding", "dessert"],
    ["Pancakes", "dessert"],
    ["Rührei mit Speck", "breakfast"],
    ["Overnight oats", "breakfast"],
  ])("%s is %s", (title, expected) => expect(kind(title)).toBe(expected));

  it("the title wins over the category and the category over the ingredients", () => {
    expect(kind("Brotsuppe", "Brot")).toBe("soup");
    expect(kind("Abendessen", "Dessert", ["Fleisch"])).toBe("dessert");
    expect(kind("Abendessen", "", ["200 g Lachs"])).toBe("fish");
  });
  it("does not take 'Eis' out of 'Reis' or a short word out of a longer one", () => {
    expect(kind("Gebratener Reis")).not.toBe("dessert");
    expect(kind("Code")).toBe("default");
  });
  it("is default when nothing says", () => {
    expect(kind("Abendessen")).toBe("default");
    expect(kind("", undefined, [])).toBe("default");
  });
});

describe("dishSvg", () => {
  it.each(DISH_CATEGORIES)("%s is a self-contained 800 by 500 picture", (c) => {
    const svg = dishSvg(c);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"')).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).not.toMatch(/<script|<image|href=|javascript:|<style|font-family|<text|https?:\/\/(?!www\.w3\.org)/);
    expect(svg).not.toMatch(/NaN|undefined/);
    expect(svg.length).toBeLessThan(8000);
  });
  it("each kind has its own picture", () => {
    expect(new Set(DISH_CATEGORIES.map((c) => dishSvg(c))).size).toBe(DISH_CATEGORIES.length);
  });
  it("is given as the bytes of an svg file", () => {
    const f = dishCover("soup");
    expect(f.extension).toBe("svg");
    expect(new TextDecoder().decode(f.data)).toBe(dishSvg("soup"));
  });
});
