// Free text for "What can I cook?" (#249): dictated sentences in German and English are read into items; amounts,
// packaging and sentence words fall away, negations are never "there", typos are corrected only to words of the
// user's own recipes and only where that is safe. Self-written sentences.
import { describe, expect, it } from "vitest";
import { correctTypos, haveItems, isLoose, makeVocabulary } from "../src/haveText";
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
    ["Nudeln und Schinken", ["Nudeln", "Schinken"]],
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
    ["A few potatoes and carrots and a pinch of chili", ["potatoes", "carrots", "chili"]],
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

describe("with and mit cut the piece like any preposition", () => {
  it("keeps only what stands before it", () => {
    expect(haveItems("Tortellini mit Spinat")).toEqual(["Tortellini"]);
    expect(haveItems("Nudeln mit Sahne")).toEqual(["Nudeln"]);
    expect(haveItems("pasta with cream")).toEqual(["pasta"]);
    expect(haveItems("Ich habe Reis mit Gemüse und Eier")).toEqual(["Reis", "Eier"]);
  });
});

describe("what is needed, to buy or wanted is not there", () => {
  it.each([
    ["Ich habe Nudeln, aber ich brauche noch Eier", ["Nudeln"]],
    ["Ich habe Nudeln aber ich brauche noch Eier und Milch", ["Nudeln"]],
    ["Ich muss noch Milch kaufen", []],
    ["Ich muss Milch und Eier besorgen, Butter habe ich", ["Butter"]],
    ["Mir fehlt noch Mehl und Zucker", []],
    ["Mehl und Zucker fehlen", []],
    ["Ich bräuchte noch Hefe", []],
    ["Milch muss weg, Eier brauche ich", ["Milch"]],
    ["Die Milch muss verbraucht werden", ["Milch"]],
    ["The yoghurt has to go and I need to use up the cheese", ["yoghurt", "cheese"]],
    ["Ich habe Eier, die müssen weg", ["Eier"]],
    ["Ich suche ein Rezept mit Hackfleisch", []],
    ["Ich habe Reis und brauche Zwiebeln", ["Reis"]],
    ["I need eggs and milk but I have pasta", ["pasta"]],
    ["I have pasta, I need to buy cheese", ["pasta"]],
    ["I'm looking for cream, I have butter", ["butter"]],
    ["I have rice, I should get more milk", ["rice"]],
    ["Ich möchte Lasagne machen. Ich habe Nudeln", ["Nudeln"]],
    ["Ich würde gern Pizza backen und habe Mehl", ["Mehl"]],
    ["I want to make lasagna", []],
    ["I would like to cook something with eggs", []],
    ["Ich habe Nudeln und möchte Tomatensoße kochen", ["Nudeln"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("what is gone negates the pieces before it", () => {
  it.each([
    ["Eier und Milch sind alle", []],
    ["Eggs and milk are gone", []],
    ["Ich habe Nudeln, Eier und Milch sind alle", ["Nudeln"]],
    ["Nudeln habe ich, Eier und Milch sind aufgebraucht", ["Nudeln"]],
    ["Nudeln habe ich. Eier und Milch sind aufgebraucht", ["Nudeln"]],
    ["Ich habe Nudeln, aber Eier und Milch sind leer", ["Nudeln"]],
    ["Butter ist alle, Reis habe ich noch", ["Reis"]],
    ["I have rice but the eggs and the milk are used up", ["rice"]],
    ["Cream is finished. I have butter", ["butter"]],
    ["Eier\nMilch ist alle", ["Eier"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("a negation goes on only while it covers a name", () => {
  it.each([
    ["Ich weiß nicht, was ich kochen soll, ich habe Nudeln", ["Nudeln"]],
    ["Ich habe nicht viel, Eier und Mehl", ["Eier", "Mehl"]],
    ["I'm not sure what to cook, I have pasta and cheese", ["pasta", "cheese"]],
    ["I took chicken out of the freezer and I have rice", ["chicken", "rice"]],
    ["keine Eier, Milch und Mehl", []],
    ["Was ich nicht habe, sind Eier und Milch", []],
    ["Was ich nicht habe, sind Eier und Milch, aber ich habe Mehl", ["Mehl"]],
    ["I don't have, um, eggs or milk", []],
    ["Ich habe keine, äh, Eier", []],
    ["Ich habe keine Eier und habe Milch", ["Milch"]],
    ["Ich habe nicht viel, aber Eier", ["Eier"]],
    ["We're out of milk and eggs, but we have butter", ["butter"]],
    ["We ran out of milk, we have rice", ["rice"]],
    ["I have no eggs, only rice", ["rice"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("a name ends at a preposition or word of use, found before small words are dropped", () => {
  it.each([
    ["ground beef for the burgers", ["ground beef"]],
    ["spinach for the lasagna", ["spinach"]],
    ["Hackfleisch für die Burger und Spinat zum Überbacken", ["Hackfleisch", "Spinat"]],
    ["a pack of spaghetti for tonight", ["spaghetti"]],
    ["something for dinner and eggs", ["eggs"]],
    ["mit Eiern", ["Eiern"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("a question names what is at home after mit/with", () => {
  it.each([
    ["Was kann ich mit Eiern und Milch kochen?", ["Eiern", "Milch"]],
    ["What can I cook with eggs and milk?", ["eggs", "milk"]],
    ["Was soll ich heute kochen? Ich habe Reis", ["Reis"]],
    ["Ich möchte Lasagne mit Spinat machen", []],
    ["I want to make lasagna with spinach", []],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("a question names only what mit/with names, until a negation or need", () => {
  it.each([
    ["Was kann ich mit Eiern kochen, ich habe keine Milch", ["Eiern"]],
    ["What can I make with chicken, no rice", ["chicken"]],
    ["What can I make with chicken if I have no rice", ["chicken"]],
    ["Was kann ich kochen, ich habe Hähnchen mit Haut und keine Eier", ["Hähnchen"]],
    ["What can I cook with eggs, I need milk", ["eggs"]],
    ["Was kann ich mit Eiern und Milch kochen, aber Milch ist alle", ["Eiern"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("gone at the end of a piece", () => {
  it.each([
    ["Die Milch ist aus", []],
    ["Der Reis ist weg", []],
    ["Milk is out", []],
    ["Die Eier sind alle leider", []],
    ["Eier sind alle schon weg", []],
    ["Die Butter ist abgelaufen", []],
    ["Die Milch ist leer", []],
    ["Ich hatte noch Hackfleisch, aber das ist alle", []],
    ["I had chicken but it's gone", []],
    ["Ich habe Reis, Eier sind alle. Das Mehl ist leider weg", ["Reis"]],
    ["Ich habe Eier, die sind alle", []],
    ["Ich habe Tomaten aus der Dose", ["Tomaten"]],
    ["Ich habe alle Zutaten für Pizza", ["Zutaten"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("gone drops only the piece it is about (#265)", () => {
  it.each([
    ["Im Kühlschrank sind noch Eier und Butter, Milch ist leider alle", ["Eier", "Butter"]],
    ["Es gibt noch Reis und Linsen, aber die Sahne ist leer", ["Reis", "Linsen"]],
    ["Eier sind aus, Butter hab ich noch", ["Butter"]],
    ["We still have rice, the milk is gone", ["rice"]],
    ["There are still eggs and butter, the milk is gone", ["eggs", "butter"]],
    ["Eier, Butter, Milch ist alle", []],
    ["Eier und Milch ist alle", []],
    ["Im Kühlschrank sind noch Eier, Milch und Butter ist leider alle", []],
    ["Ich habe Eier, Butter und Milch ist auch alle", ["Eier"]],
    ["Ich habe Nudeln und Eier und Milch ist alle", ["Nudeln"]],
    ["Ich habe noch Eier, Mehl und Zucker fehlt", ["Eier"]],
    ["Im Kühlschrank sind noch Eier, Milch, und Butter ist leider alle", []],
    ["Ich habe Eier, Butter, und Milch ist auch alle", ["Eier"]],
    ["Ich habe Eier, Butter, Milch ist alle", ["Eier"]],
    ["Im Kühlschrank sind noch Eier, Butter, Milch ist alle", ["Eier"]],
    ["Ich habe Eier, Butter, Milch fehlt", ["Eier"]],
    ["Ich habe Eier, Butter, mir fehlt Mehl", ["Eier", "Butter"]],
    ["There are still eggs, milk, and butter is gone", []],
    ["Ich habe Nudeln und Milch ist alle", ["Nudeln"]],
    ["I have pasta and the milk is gone", ["pasta"]],
    ["Ich habe Eier und mir fehlt Mehl", ["Eier"]],
    ["Im Kühlschrank sind noch Eier und Butter, Milch fehlt leider", ["Eier", "Butter"]],
    ["Im Kühlschrank sind noch Eier und Butter, Milch und Mehl fehlen", ["Eier", "Butter"]],
    ["Im Kühlschrank sind noch Eier und Butter, Milch und Sahne sind alle", ["Eier", "Butter"]],
    ["Eier sind alle, Butter und Milch ist auch alle", []],
    ["The eggs are gone, butter and milk is gone too", []],
    ["We have rice and eggs, the milk is all gone", ["rice", "eggs"]],
    ["We have rice and eggs, milk's all used up", ["rice", "eggs"]],
    ["Im Kühlschrank ist noch Käse und Butter, Milch ist alle", ["Käse", "Butter"]],
    ["Im Kühlschrank liegen noch Eier und Butter, Milch ist alle", ["Eier", "Butter"]],
    ["There's rice and pasta, the milk is gone", ["rice", "pasta"]],
    ["Ich habe Nudeln und Eier und Milch sind alle", ["Nudeln"]],
    ["Eggs and milk, all gone", []],
    ["Eier und Milch, beides ist alle", []],
    ["Eier, Milch und Butter, alles ist alle", []],
    ["Eggs, milk, butter, everything is gone", []],
    ["Eggs, milk, butter, all of it is gone", []],
    ["Eggs and milk, both are gone", []],
    ["Im Vorrat sind noch Nudeln, Eier und Milch sind alle", ["Nudeln"]],
    ["Butter ist alle", []],
    ["Die Eier sind alle und Butter, Milch ist auch weg", []],
    ["The eggs are gone and butter, the milk is gone", []],
    // A closing word after the marker keeps it a statement of its own, as a person reads it.
    ["Ich habe Eier, Butter, Milch fehlt mir", ["Eier", "Butter"]],
    ["I have eggs, butter, the milk is gone too", ["eggs", "butter"]],
    ["Ich habe Eier, Butter, Milch fehlt uns komplett", ["Eier", "Butter"]],
    ["I have eggs, butter, milk is gone unfortunately", ["eggs", "butter"]],
    ["Ich habe Eier, Butter, Milch fehlt", ["Eier"]],
    // A closing word is no name: it neither makes a name nor lets a "gone" count something as there.
    ["I had chicken but it's gone too", []],
    ["Ich hatte noch Hackfleisch, aber das ist komplett alle", []],
    ["Was kann ich mit Eiern und Milch kochen, aber Milch fehlt mir", ["Eiern"]],
    ["Ich habe Mehl, mir fehlt Zucker", ["Mehl"]],
    // Where the closing word stands decides how far "gone" reaches; a word in front of the marker keeps the
    // cautious reading (an item too few, never one too many).
    ["Ich habe Eier, Butter, Milch ist leider alle", ["Eier"]],
    ["Ich habe Eier, Butter, Milch ist alle leider", ["Eier", "Butter"]],
    ["I have eggs, butter, the milk is also gone", ["eggs"]],
    ["Butter ist alle", []],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("alle is gone only at the end of a piece", () => {
  it("is no negation in front of a name", () => {
    expect(haveItems("Ich habe alle Zutaten für Pizza")).toEqual(["Zutaten"]);
    expect(haveItems("Eier sind alle")).toEqual([]);
  });
});

describe("abbreviations with a period", () => {
  it("do not end the sentence", () => {
    expect(haveItems("2 EL. Mehl, 3 Stk. Eier und ca. 200 g Reis.")).toEqual(["Mehl", "Eier", "Reis"]);
    expect(haveItems("Ich habe 2 EL. Honig. Dazu Butter")).toEqual(["Honig", "Butter"]);
    expect(haveItems("1 gestr. TL. Salz und 1 Msp. Zimt")).toEqual(["Salz", "Zimt"]);
    expect(haveItems("Ich habe Tomaten in der Dose. Eier auch")).toEqual(["Tomaten", "Eier"]);
    expect(haveItems("Ich habe ein Glas Gurken. Zwei Zehen Knoblauch")).toEqual(["Gurken", "Knoblauch"]);
    expect(haveItems("Dr. Oetker Backpulver und Mehl")).toEqual(["Dr Oetker Backpulver", "Mehl"]);
  });
  it("keeps a unit at the end only where it is a thing: cloves, Zehen", () => {
    expect(haveItems("I have 3 cloves")).toEqual(["cloves"]);
    expect(haveItems("Ich habe Zehen")).toEqual(["Zehen"]);
    expect(haveItems("Ich habe noch 2 EL")).toEqual([]);
    expect(haveItems("I have 500 g")).toEqual([]);
    expect(haveItems("I have a can")).toEqual([]);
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
  const known = makeVocabulary(
    new Set(["zucchin", "spaghetti", "schlagsahn", "butter", "lauch", "lachs", "kichererbs"]),
  );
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
    expect(correctTypos([["kartoffell"]], makeVocabulary(two), keep)).toEqual([["kartoffell"]]);
  });
  it("leaves words that must stay as they are", () => {
    expect(correctTypos([["sourr"]], makeVocabulary(new Set(["source"])), new Set(["sourr"]))).toEqual([["sourr"]]);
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
  it("finds a recipe from cloves, and not from a bare unit", () => {
    const spice = prepareRecipes([recipe("Mulled wine", ["1 bottle red wine", "4 cloves", "1 cinnamon stick"])]);
    expect(cookFromHome(spice, "I have 3 cloves")).toHaveLength(1);
    expect(cookFromHome(spice, "I have 3 g")).toEqual([]);
  });
  it("does not count what is needed or gone as there", () => {
    expect(titles("Ich habe Spaghetti, aber ich brauche noch Eier")).toContain("Carbonara");
    expect(
      cookFromHome(prepared, "Ich habe Spaghetti, aber ich brauche noch Eier").find((m) => m.title === "Carbonara")
        ?.missing,
    ).toContain("Eier");
    expect(titles("Ich muss noch Zwiebeln kaufen")).toEqual([]);
    expect(titles("Tomaten und Zwiebeln sind alle")).toEqual([]);
    expect(titles("Ich möchte Spaghetti al pomodoro kochen")).toEqual([]);
  });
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
  it("reads an extra ending letter as the same word, but a compound stays another ingredient", () => {
    expect(titles("Sahnee")).toEqual(["Zucchinipfanne"]);
    expect(titles("Zwiebelsuppe")).toEqual([]);
  });
});

describe("trailing fillers are neutral after every gone marker (#279)", () => {
  // The same sentence without its last word, whatever that reading is (cautious or not).
  it.each([
    "I have eggs, butter, the milk is out now",
    "I have eggs, butter, the milk is gone now",
    "I have eggs, butter, the milk is gone already",
    "I have eggs, butter, the milk is used up anymore",
    "I have eggs, butter, milk is gone again",
    "Ich habe Eier, Butter, die Milch ist aus jetzt",
    "Ich habe Eier, Butter, die Milch ist aufgebraucht schon",
    "Ich habe Eier, Butter, die Milch ist leider alle jetzt",
    "Ich habe Eier, Butter, Milch fehlt jetzt",
    "Ich habe Eier, Butter, Milch fehlt schon",
    "Ich habe Eier, Butter, Milch fehlt mir jetzt",
    "Ich habe Eier, Butter, Milch fehlt leider jetzt",
    "Eier sind alle schon",
    "Eier und Milch fehlen mir jetzt",
    "Die Milch ist weg jetzt",
    "Milch fehlt mir jetzt",
    "Ich habe Reis, Eier sind alle jetzt. Mehl ist weg schon",
  ])("%s reads like the same sentence without its last word", (text) => {
    expect(haveItems(text)).toEqual(haveItems(text.replace(/[ ]+\S+$/u, "")));
  });
  it.each([
    ["I have eggs, butter, the milk is out too", ["eggs", "butter"]],
    ["I have eggs, butter, the milk is gone too", ["eggs", "butter"]],
    ["Ich habe Eier, Butter, die Milch ist weg mir", ["Eier", "Butter"]],
    ["I have eggs, butter, the milk is out unfortunately", ["eggs", "butter"]],
    ["I have eggs, butter, the milk is gone completely", ["eggs", "butter"]],
    ["Ich habe Eier, Butter, die Milch ist alle komplett", ["Eier", "Butter"]],
    ["Ich habe Eier, Butter, die Milch ist alle völlig", ["Eier", "Butter"]],
    ["Ich habe Eier, Butter, Milch fehlt mir jetzt", ["Eier", "Butter"]],
    ["Ich habe Eier, Butter, Milch fehlt mir schon komplett", ["Eier", "Butter"]],
    // No closing word, only a filler: stays the cautious reading, a miss is better than a false "there".
    ["I have eggs, butter, the milk is gone now", ["eggs"]],
    ["I have eggs, butter, the milk is gone already", ["eggs"]],
    ["Ich habe Eier, Butter, die Milch ist aus jetzt", ["Eier"]],
    ["Ich habe Eier, Butter, die Milch ist aufgebraucht schon", ["Eier"]],
    ["Ich habe Eier, Butter, Milch fehlt jetzt", ["Eier"]],
    ["Ich habe Eier, Butter, Milch ist jetzt alle", ["Eier"]],
    ["Ich habe Eier, Butter, die Milch ist leider alle jetzt", ["Eier"]],
    ["Eier sind alle schon", []],
    ["Eier und Milch sind weg mir", []],
    ["Eier und Milch fehlen mir jetzt", []],
    ["Milk is out too", []],
    ["Milch fehlt mir jetzt", []],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("what follows a gone marker is no name (#279)", () => {
  // Small words that name nothing (time, place, degree) do not make the marker invisible. Without a closing word the
  // cautious reading stays: a miss is better than a false "there".
  it.each([
    ["I have eggs, butter, the milk is out as well", ["eggs"]],
    ["I have eggs, butter, the milk is out for now", ["eggs"]],
    ["I have eggs, butter, the milk is gone as well", ["eggs"]],
    ["Ich habe Eier, Butter, die Milch ist aus seit gestern", ["Eier"]],
    ["Ich habe Eier, Butter, Milch ist alle bei uns", ["Eier"]],
    ["Ich habe Eier, Butter, die Milch ist alle seit gestern", ["Eier"]],
    ["Ich habe Eier, Butter, die Milch ist weg für heute", ["Eier"]],
    ["Milk is out as well", []],
    ["Die Milch ist aus seit gestern", []],
    ["Milch ist alle bei uns", []],
    // A time, place or purpose word right after the marker opens an adverbial, whatever noun follows.
    ["Die Milch ist aus seit dem Wochenende", []],
    ["Milch ist alle seit der Party", []],
    ["Milch ist alle bei Oma", []],
    ["The milk is out for the weekend", []],
    // Counterpart of the "seit gestern" row above: the noun of the adverbial ("Party") does not close the piece either.
    ["Ich habe Eier, Butter, Milch ist alle wegen der Party", ["Eier"]],
    ["Ich habe Eier, Butter, Milch ist alle seit der Party", ["Eier"]],
    // The nouns of the adverbial are no name: the earlier clause's Milch is still matched.
    ["Die Milch ist alle seit der Party", []],
    ["Ich habe Milch und Eier, aber die Milch ist alle bei Oma", ["Eier"]],
    ["I have milk and eggs, but the milk is out since the party", ["eggs"]],
    ["I have milk and eggs, but the milk is out at grandma's", ["eggs"]],
    ["I have milk and eggs, but the milk is gone until Friday", ["eggs"]],
    ["I have milk and eggs, but the milk is out because of the party", ["eggs"]],
    // "out of" in front of an article or packaging is a preposition like "aus".
    ["Tomatoes out of a tin", ["Tomatoes"]],
    ["I have beans out of a can", ["beans"]],
    ["Beans out of a can", ["Beans"]],
    // Packaging, numbers and amounts after "aus" or "alle" make a preposition or a quantity, not "gone".
    ["Tomaten aus Dose", ["Tomaten"]],
    ["Mais aus Glas", ["Mais"]],
    ["Kichererbsen aus 1 Dose", ["Kichererbsen"]],
    ["Nudeln aus Packung", ["Nudeln"]],
    ["Eier, alle 10 Stück", ["Eier"]],
    ["Eier alle 6", ["Eier"]],
    // A name after the word keeps it a word of the ingredient.
    ["Tomaten aus der Dose", ["Tomaten"]],
    ["Ich habe Tomaten aus Spanien", ["Tomaten"]],
    ["I have all vegetables", ["all vegetables"]],
    ["Ich habe alle Zutaten", ["Zutaten"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });
});

describe("words that start a further statement and place phrases cut only between plain pieces (#619)", () => {
  it.each([
    [
      "Ich habe noch Tomaten und Paprika im Kühlschrank außerdem noch Hähnchenbrustfilet",
      ["Tomaten", "Paprika", "Hähnchenbrustfilet"],
    ],
    [
      "Ich habe noch Tomaten und Paprika im Kühlschrank, außerdem noch Hähnchenbrustfilet",
      ["Tomaten", "Paprika", "Hähnchenbrustfilet"],
    ],
    ["Eier ausserdem Mehl", ["Eier", "Mehl"]],
    ["Milch zudem Butter", ["Milch", "Butter"]],
    ["Ich habe Reis zusätzlich Linsen", ["Reis", "Linsen"]],
    ["Ich habe Reis zusaetzlich Linsen", ["Reis", "Linsen"]],
    ["Reis weiterhin Linsen", ["Reis", "Linsen"]],
    ["Reis, zudem Linsen", ["Reis", "Linsen"]],
    ["Eier und Milch zudem.", ["Eier", "Milch"]],
    ["also ich habe Eier", ["Eier"]],
  ])("%s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });

  it.each([
    ["I have eggs besides milk", ["eggs", "milk"]],
    ["I have eggs, besides milk", ["eggs", "milk"]],
    ["I have eggs as well as milk", ["eggs", "milk"]],
    ["I also have eggs", ["eggs"]],
    ["no eggs besides milk", []],
  ])("%s", (text, items) => {
    expect(lower(haveItems(text))).toEqual(items);
  });

  it.each([
    ["Ich brauche außerdem Milch", []],
    ["Ich brauche dann Milch", []],
    ["Mir fehlt zudem Mehl", []],
    ["Mir fehlt außerdem noch Mehl und Zucker", []],
    ["Ich habe Nudeln, aber ich brauche zusätzlich noch Eier", ["Nudeln"]],
    ["Milch habe ich außerdem keine mehr", []],
    ["Die Milch ist weiterhin nicht da", []],
    ["Eier sind zudem keine mehr da", []],
    ["keine Eier außerdem Milch", []],
    ["Eier im Kühlschrank waren keine mehr", []],
    ["Milch im Kühlschrank finde ich nicht", []],
    ["Tomaten im Kühlschrank sehe ich keine", []],
    ["Milch im Kühlschrank ist alle", []],
    ["Eier sind alle außerdem Milch", ["Milch"]],
    ["Eier sind alle dann Milch", ["Milch"]],
    ["Die Eier sind alle im Kühlschrank ist noch Milch", ["Milch"]],
    ["Die Milch ist leer im Kühlschrank sind noch Eier", ["Eier"]],
    ["Eier sind aus im Kühlschrank habe ich noch Butter", ["Butter"]],
    ["Eier dann Milch", ["Eier", "Milch"]],
  ])("a marker is never separated from what it covers: %s", (text, items) => {
    expect(haveItems(text)).toEqual(items);
  });

  it.each([
    ["Ich muss heute nicht einkaufen, Reis und Nudeln sind noch übrig", ["Reis", "Nudeln"]],
    ["Mir fehlt nichts, Eier liegen noch im Kühlschrank", ["Eier"]],
    ["Nothing to buy, eggs are still there", ["eggs"]],
    ["No, eggs are still left", ["eggs"]],
    ["I have eggs then milk", ["eggs", "milk"]],
    ["I need then milk", []],
  ])("a marker without a name does not take what follows: %s", (text, items) => {
    expect(lower(haveItems(text))).toEqual(lower(items));
  });

  it("does not read ebenso as a cut or an item", () => {
    expect(haveItems("Eier habe ich ebenso wenig wie Milch")).toEqual([]);
    expect(haveItems("Reis ebenso Linsen")).toEqual(["Reis Linsen"]);
  });

  it("cuts at a place phrase between two plain pieces only", () => {
    expect(haveItems("Paprika im Kühlschrank Hähnchen")).toEqual(["Paprika", "Hähnchen"]);
    expect(haveItems("Ich habe im Kühlschrank Tomaten")).toEqual(["Tomaten"]);
    expect(haveItems("Ich habe Eier im Kühlschrank noch Milch")).toEqual(["Eier", "Milch"]);
    expect(haveItems("Ich habe Paprika im Kühlschrank auch noch Hähnchen")).toEqual(["Paprika", "Hähnchen"]);
    expect(haveItems("Eier im Kühlschrank und im Gefrierfach Erbsen")).toEqual(["Eier", "Erbsen"]);
    expect(lower(haveItems("eggs in the fridge and in the freezer peas"))).toEqual(["eggs", "peas"]);
  });

  it("is no loose run when a gone item, a place phrase or a further word may hide a negation", () => {
    for (const t of [
      "Eier sind alle außerdem Milch",
      "Die Eier sind alle im Kühlschrank ist noch Milch",
      "Die Milch ist leer im Kühlschrank sind noch Eier",
      "Eier habe ich ebenso wenig wie Milch",
    ])
      expect(isLoose(t, haveItems(t))).toBe(false);
    expect(isLoose("tomaten eier", ["tomaten eier"])).toBe(true);
  });

  const R = (title: string, line: string) => recipe(title, [line]);
  const eats = prepareRecipes([
    R("Eierspeise", "4 Eier"),
    R("Milchbrei", "1 l Milch"),
    R("Butterbrot", "100 g Butter"),
  ]);
  const cooks = (text: string) => cookFromHome(eats, text).map((m) => m.title);
  it.each([
    ["Die Eier sind alle im Kühlschrank ist noch Milch", ["Milchbrei"]],
    ["Die Milch ist leer im Kühlschrank sind noch Eier", ["Eierspeise"]],
    ["Eier sind aus im Kühlschrank habe ich noch Butter", ["Butterbrot"]],
    ["Eier sind alle außerdem Milch", ["Milchbrei"]],
    ["Eier habe ich ebenso wenig wie Milch", []],
  ])("what is gone or negated is not there for a recipe: %s", (text, found) => {
    expect(cooks(text)).toEqual(found);
  });

  const german = ["2 Tomaten", "1 Zwiebel", "4 Eier"];
  const english = ["2 tomatoes", "1 onion", "4 eggs"];
  it.each([
    ["Im Kühlschrank habe ich Tomaten Zwiebeln Eier", german],
    ["eggs onions tomatoes in the fridge", english],
    ["What can I make with tomatoes onions eggs", english],
    ["Was kann ich mit Tomaten Zwiebeln Eiern kochen", german],
  ])("a dictated run without separators keeps all its words: %s", (text, lines) => {
    const m = cookFromHome(prepareRecipes([recipe("Pfanne", lines)]), text);
    expect(m.map((x) => x.have)).toEqual([3]);
    expect(m[0].missing).toEqual([]);
  });

  it("reads genauso/ebenso wenig as a negation only in front of wie or at the end", () => {
    expect(haveItems("Eier habe ich genauso wenig wie Milch")).toEqual([]);
    expect(haveItems("Eier habe ich ebenfalls wenig")).toEqual([]);
    expect(haveItems("Ich habe genauso wenig Zucker wie Salz").join(" ")).toContain("Zucker");
    expect(haveItems("Ich habe genauso wenig Zucker")).toEqual(["Zucker"]);
  });

  it("known limit: a need after a statement of having covers the whole sentence", () => {
    // A miss is the safe side: a false "you have it" is worse.
    expect(haveItems("Ich habe noch Eier dann brauche ich Mehl")).toEqual([]);
  });
});
