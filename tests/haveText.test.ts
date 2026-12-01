// Free text for "What can I cook?" (#249): dictated sentences in German and English are read into items; amounts,
// packaging and sentence words fall away, negations are never "there", typos are corrected only to words of the
// user's own recipes and only where that is safe. Self-written sentences.
import { describe, expect, it } from "vitest";
import { correctTypos, haveItems } from "../src/haveText";
import { cookFromHome, haveFrom, prepareRecipes, type CookRecipe } from "../src/cookFromHome";

const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());

describe("haveItems, German", () => {
  it.each([
    ["Ich hab noch ein paar Tomaten, eine halbe Packung Spaghetti und Sahne", ["Tomaten", "Spaghetti", "Sahne"]],
    ["Ich habe noch zwei Zwiebeln, 500 g Hackfleisch und etwas Reis.", ["Zwiebeln", "Hackfleisch", "Reis"]],
    ["Im Kühlschrank sind noch Eier, ein Becher Joghurt sowie ein Stück Käse", ["Eier", "Joghurt", "Käse"]],
    ["Zu Hause habe ich Kartoffeln & Möhren + Lauch", ["Kartoffeln", "Möhren", "Lauch"]],
    ["eine Dose Kidneybohnen, ein Glas Gurken und ein Bund Petersilie", ["Kidneybohnen", "Gurken", "Petersilie"]],
    ["Ich möchte heute etwas kochen. Ich habe Nudeln, Pesto", ["Nudeln", "Pesto"]],
    ["Tomaten\nZwiebeln\nKnoblauch", ["Tomaten", "Zwiebeln", "Knoblauch"]],
    ["ca. 2 EL Mehl; 1,5 kg Kartoffeln", ["Mehl", "Kartoffeln"]],
    ["Nudeln mit Sahne und Schinken", ["Nudeln", "Sahne", "Schinken"]],
    ["Tomaten aus der Dose und Zucchini", ["Tomaten", "Zucchini"]],
    ["ein bisschen Butter, viel Milch, ganz wenig Mehl", ["Butter", "Milch", "Mehl"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
  it("keeps what makes another ingredient", () => {
    expect(haveItems("saure Sahne, Kokosmilch und Tomatenmark")).toEqual(["saure Sahne", "Kokosmilch", "Tomatenmark"]);
  });
  it("leaves out what is not there", () => {
    expect(haveItems("Ich habe keine Eier, aber Milch")).toEqual(["Milch"]);
    expect(haveItems("Ich habe Tomaten und keine Zwiebeln")).toEqual(["Tomaten"]);
    expect(haveItems("Kein Mehl, keine Hefe und kein Zucker")).toEqual([]);
    expect(haveItems("Reis ist alle, Nudeln habe ich noch")).toEqual(["Nudeln"]);
    expect(haveItems("Ich habe keine Eier und Milch, aber Butter")).toEqual(["Butter"]);
    expect(haveItems("Nudeln ohne Ei")).toEqual(["Nudeln"]);
    expect(haveItems("Eier\nkeine Milch\nButter")).toEqual(["Eier", "Butter"]);
  });
});

describe("haveItems, English", () => {
  it.each([
    ["I still have some tomatoes, half a pack of spaghetti and cream", ["tomatoes", "spaghetti", "cream"]],
    ["There is a can of chickpeas, two onions and a bit of garlic.", ["chickpeas", "onions", "garlic"]],
    ["I've got 200 g of rice, a jar of salsa & some cheese", ["rice", "salsa", "cheese"]],
    ["in the fridge I have a couple of eggs, a bunch of parsley and leftover chicken", ["eggs", "parsley", "chicken"]],
    ["A few potatoes with carrots and a pinch of chili", ["potatoes", "carrots", "chili"]],
    ["What can I cook? I have pasta and cloves", ["pasta", "cloves"]],
    ["2 cloves garlic, 3 tbsp olive oil", ["garlic", "olive oil"]],
    ["half a loaf of bread plus a slice of ham", ["bread", "ham"]],
  ])("%s", (text, items) => {
    expect(lower(haveItems(text))).toEqual(items);
  });
  it("leaves out what is not there", () => {
    expect(haveItems("I have no eggs but some milk")).toEqual(["milk"]);
    expect(haveItems("I don't have flour, only sugar")).toEqual(["sugar"]);
    expect(haveItems("We're out of butter, but there is cheese")).toEqual(["cheese"]);
    expect(haveItems("pasta without cheese")).toEqual(["pasta"]);
    expect(haveItems("no milk and no eggs")).toEqual([]);
  });
});

describe("haveItems, general", () => {
  it("is empty for text without an item", () => {
    expect(haveItems("")).toEqual([]);
    expect(haveItems("  ,, ; \n . ")).toEqual([]);
    expect(haveItems("Ich habe noch etwas")).toEqual([]);
  });
  it("names an item once", () => {
    expect(haveItems("Tomaten, tomaten und noch Tomaten")).toEqual(["Tomaten"]);
  });
  it("keeps an item of several words as it is", () => {
    expect(haveItems("Ich habe Olivenöl, rote Zwiebeln und brauner Zucker")).toEqual([
      "Olivenöl",
      "rote Zwiebeln",
      "brauner Zucker",
    ]);
  });
  it("reads a long dictation to the end, but at most 60 items", () => {
    const text = Array.from({ length: 80 }, (_, i) => `Zutat${String.fromCharCode(97 + (i % 26))}${i}`).join(", ");
    expect(haveItems(text)).toHaveLength(60);
  });
  it("is read the same through haveFrom", () => {
    expect(haveFrom("ein paar Tomaten und 2 Zwiebeln")).toEqual([["tomat"], ["zwiebel"]]);
  });
});

describe("correctTypos", () => {
  const known = new Set(["zucchin", "spaghetti", "schlagsahn", "butter", "lauch", "lachs", "kichererbs"]);
  const keep = new Set(["sour"]);
  const fix = (...w: string[]) => correctTypos([w], known, keep)[0];
  it("corrects one wrong, missing, extra or swapped letter in a longer word", () => {
    expect(fix("zuchin")).toEqual(["zucchin"]);
    expect(fix("spagetti")).toEqual(["spaghetti"]);
    expect(fix("spaghettti")).toEqual(["spaghetti"]);
    expect(fix("spaghteti")).toEqual(["spaghetti"]);
    expect(fix("kichererbsn")).toEqual(["kichererbs"]);
  });
  it("leaves known words, short words and words two letters away", () => {
    expect(fix("butter")).toEqual(["butter"]);
    expect(fix("lauh")).toEqual(["lauh"]);
    expect(fix("lauch")).toEqual(["lauch"]);
    expect(fix("spagetii")).toEqual(["spagetii"]);
    expect(fix("zuccini")).toEqual(["zuccini"]);
  });
  it("does not take another first letter for a typo", () => {
    expect(fix("mutter")).toEqual(["mutter"]);
  });
  it("does not guess between two known words", () => {
    const two = new Set(["kartoffel", "kartoffeln"]);
    expect(correctTypos([["kartoffell"]], two, keep)).toEqual([["kartoffell"]]);
  });
  it("leaves words that must stay as they are", () => {
    expect(correctTypos([["sourr"]], new Set(["source"]), new Set(["sourr"]))).toEqual([["sourr"]]);
  });
});

const recipe = (title: string, lines: string[]): CookRecipe => ({
  path: `${title}.md`,
  title,
  ingredients: [{ ingredients: lines }],
});
const prepared = prepareRecipes([
  recipe("Spaghetti al pomodoro", ["400 g Spaghetti", "800 g Tomaten", "1 Zwiebel", "Salz"]),
  recipe("Carbonara", ["400 g Spaghetti", "4 Eier", "150 g Speck", "Parmesan"]),
  recipe("Zucchinipfanne", ["2 Zucchini", "1 Zwiebel", "100 g Sahne"]),
]);
const titles = (text: string) => cookFromHome(prepared, text).map((m) => m.title);

describe("what can I cook from a dictated sentence", () => {
  it("finds recipes from a sentence", () => {
    expect(titles("Ich hab noch ein paar Tomaten, eine halbe Packung Spaghetti und eine Zwiebel")[0]).toBe(
      "Spaghetti al pomodoro",
    );
    const english = prepareRecipes([recipe("Tomato pasta", ["400 g spaghetti", "800 g tomatoes", "1 onion", "salt"])]);
    expect(
      cookFromHome(english, "I still have some tomatoes, half a pack of spaghetti and an onion")[0].missing,
    ).toEqual([]);
  });
  it("corrects a typo to the word of a recipe", () => {
    expect(titles("Spagetti und Tomaten")[0]).toBe("Spaghetti al pomodoro");
    expect(titles("Zuchini")).toEqual(["Zucchinipfanne"]);
  });
  it("does not count what the user says they do not have", () => {
    const m = cookFromHome(prepared, "Ich habe Spaghetti, aber keine Eier");
    expect(m.find((x) => x.title === "Carbonara")?.missing).toContain("Eier");
    expect(titles("keine Tomaten")).toEqual([]);
  });
  it("does not take a similar word for the same ingredient", () => {
    expect(titles("Sahnee")).toEqual(["Zucchinipfanne"]);
    expect(titles("Zwiebelsuppe")).toEqual([]);
  });
});
