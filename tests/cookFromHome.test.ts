// "What can I cook?" (#198): matching what is at home against the own recipes. Self-written test recipes.
// A line counted as "there" is not bought, so the false "there" cases matter most (review of PR #230).
import { describe, expect, it } from "vitest";
import {
  cookFromHome as rank,
  haveFrom,
  isBasic,
  matchRecipe as matchOne,
  prepareRecipes,
  type CookRecipe,
} from "../src/cookFromHome";

const matchRecipe = (r: CookRecipe, have: string[][]) => matchOne(prepareRecipes([r])[0], have);
const cookFromHome = (rs: CookRecipe[], input: string) => rank(prepareRecipes(rs), input);
const recipe = (title: string, lines: string[], extra: Partial<CookRecipe> = {}): CookRecipe => ({
  path: `Recipes/${title}.md`,
  title,
  ingredients: [{ ingredients: lines }],
  ...extra,
});
/** Is the single line there with what is typed? */
const there = (line: string, typed: string) => matchRecipe(recipe("R", [line]), haveFrom(typed))?.have === 1;

const soup = recipe("Tomatensuppe", [
  "1 Zwiebel",
  "2 Knoblauchzehen",
  "2 EL Olivenöl",
  "800 g gehackte Tomaten",
  "500 ml Wasser",
  "Salz und Pfeffer",
  "100 ml Sahne (optional)",
]);
const pasta = recipe("Spaghetti mit Tomaten", [
  "500 g Spaghetti",
  "400 g Tomaten",
  "1 Zwiebel",
  "50 g Parmesan, gerieben",
]);

describe("what is at home", () => {
  it("is split at commas, new lines, and, und, oder, plus and slash", () => {
    expect(haveFrom("Tomaten, Zwiebeln\nNudeln und Sahne + Eier / Milch oder Butter")).toHaveLength(7);
    expect(haveFrom("  ,\n ")).toEqual([]);
  });
  it("items typed with spaces only are also taken word by word, but a changed kind stays changed", () => {
    expect(cookFromHome([soup], "Tomaten Zwiebeln")[0]).toMatchObject({ have: 2 });
    expect(cookFromHome([recipe("R", ["200 ml cream"])], "sour cream")).toEqual([]);
    expect(cookFromHome([recipe("R", ["2 chicken breasts"])], "chicken stock")).toEqual([]);
    expect(cookFromHome([recipe("R", ["200 g cream"])], "cream cheese")).toEqual([]);
    expect(cookFromHome([recipe("R", ["100 g peanuts"])], "peanut butter")).toEqual([]);
    expect(cookFromHome([recipe("R", ["200 g olives"])], "olive oil")).toEqual([]);
    expect(cookFromHome([recipe("R", ["200 g olives"])], "extra virgin olive oil")).toEqual([]);
  });
  it("a word of state in front of the head is no item of its own", () => {
    expect(cookFromHome([recipe("R", ["1 tsp ground cumin"])], "ground beef")).toEqual([]);
    expect(cookFromHome([recipe("R", ["200 g beef"])], "ground beef")).toHaveLength(1);
    expect(cookFromHome([recipe("R", ["2 tomatoes"])], "fresh tomatoes")).toHaveLength(1);
    expect(cookFromHome([recipe("R", ["1 piece fresh ginger"])], "fresh onions")).toEqual([]);
  });
  it("names between separators are never taken word by word", () => {
    expect(cookFromHome([recipe("R", ["800 g Tomaten"])], "Tomaten Zwiebeln, Eier")).toEqual([]);
    expect(cookFromHome([recipe("R", ["800 g Tomaten"])], "Tomaten Zwiebeln")).toHaveLength(1);
    expect(cookFromHome([soup], "Tomaten Zwiebeln")).toHaveLength(1);
  });
});

describe("sugar sorts at home", () => {
  it("Raffinadezucker and Zucker count as the same, in both directions; Puderzucker stays apart", () => {
    expect(there("500 g Raffinadezucker", "Zucker")).toBe(true);
    expect(there("500 g Zucker", "Raffinadezucker")).toBe(true);
    expect(there("500 g Zucker", "Puderzucker")).toBe(false);
  });
});

describe("basics: salt, pepper, water and cooking oil, by their whole name", () => {
  it.each(["Salz", "1 Prise Salz", "Salz und Pfeffer", "schwarzer Pfeffer", "lauwarmes Wasser", "2 EL Olivenöl"])(
    "%s is a basic",
    (l) => expect(isBasic(l)).toBe(true),
  );
  it.each([
    "olive oil",
    "1 tsp sea salt",
    "freshly ground black pepper",
    "Olivenöl extra vergine",
    "Wasser, nach Bedarf",
  ])("%s is a basic", (l) => expect(isBasic(l)).toBe(true));
  it.each([
    "Sesamöl",
    "Salzbutter",
    "2 red bell peppers",
    "red pepper flakes",
    "cayenne pepper",
    "1 tbsp sesame oil",
    "coconut oil",
    "coconut water",
    "Butter und Salz",
    "Öl und Essig",
  ])("%s is not", (l) => expect(isBasic(l)).toBe(false));
  it("in a line with a basic and something else, only the other is needed and missing", () => {
    expect(matchRecipe(recipe("R", ["Butter und Salz", "Eier"]), haveFrom("Eier"))).toMatchObject({
      need: 2,
      have: 1,
      missing: ["Butter"],
    });
    expect(matchRecipe(recipe("R", ["Salz, Pfeffer, Muskatnuss", "Eier"]), haveFrom("Eier"))!.missing).toEqual([
      "Muskatnuss",
    ]);
  });
});

describe("what covers a line", () => {
  it.each([
    ["800 g gehackte Tomaten", "Tomaten"],
    ["Tomaten aus der Dose", "Tomaten"],
    ["300 g Kirschtomaten", "Tomaten"],
    ["500 g Weizenmehl Type 550", "Mehl"],
    ["200 g Mehl", "Weizenmehl"],
    ["200 ml Schlagsahne", "Sahne"],
    ["Sahne", "Schlagsahne"],
    ["250 ml Milch", "Vollmilch"],
    ["1 Zwiebel", "rote Zwiebeln"],
    ["1 Päckchen Trockenhefe", "Hefe"],
    ["100 g Reibekäse", "Käse"],
    ["50 g Parmesan, gerieben", "Parmesan"],
    ["2 Knoblauchzehen", "Knoblauch"],
    ["2 rote Spitzpaprika", "Paprika"],
    ["500 g Rinderhackfleisch", "Hackfleisch"],
    ["3 eggs", "eggs"],
    ["2 chicken breasts", "chicken"],
    ["200 ml cream", "cream"],
  ])("%s is there with %s", (line, typed) => expect(there(line, typed)).toBe(true));
  it.each([
    ["2 Knoblauchzehen", "Lauch"],
    ["1 Bund Schnittlauch", "Lauch"],
    ["3 Frühlingszwiebeln", "Zwiebeln"],
    ["400 ml Kokosmilch", "Milch"],
    ["Buttermilch", "Milch"],
    ["Erdnussbutter", "Butter"],
    ["200 g Frischkäse", "Käse"],
    ["Puderzucker", "Zucker"],
    ["500 g Dinkelmehl", "Mehl"],
    ["500 g Mehl", "Dinkelmehl"],
    ["200 g saure Sahne", "Sahne"],
    ["Grießbrei", "Reis"],
    ["1 TL Paprikapulver", "Paprika"],
    ["Grießbrei", "Ei"],
    ["2 EL Tomatenmark", "Tomaten"],
    ["2 tbsp tomato paste", "tomatoes"],
    ["500 ml chicken stock", "chicken"],
    ["200 g sour cream", "cream"],
    ["400 ml coconut milk", "milk"],
    ["2 tbsp peanut butter", "butter"],
    ["cream cheese", "cheese"],
    ["200 ml cream", "sour cream"],
  ])("%s is not there with %s", (line, typed) => expect(there(line, typed)).toBe(false));
});

describe("a recipe against what is at home", () => {
  it("counts the needed lines; basics and optional lines are neither needed nor missing", () => {
    expect(matchRecipe(soup, haveFrom("Tomaten, Zwiebeln"))).toMatchObject({
      need: 3,
      have: 2,
      missing: ["Knoblauch"],
    });
  });
  it("skips for the shopping list what is at home, the basics and the optional lines", () => {
    expect(matchRecipe(soup, haveFrom("Tomaten, Zwiebeln"))!.skip.sort()).toEqual([
      "0-0",
      "0-2",
      "0-3",
      "0-4",
      "0-5",
      "0-6",
    ]);
  });
  it("a line with alternatives is there when one of them is, and is named by them when missing", () => {
    const r = recipe("Brötchen", ["frische Hefe oder 0,8 g Trockenhefe", "500 g Weizenmehl Type 00, bis 15 % Eiweiß"]);
    expect(matchRecipe(r, haveFrom("Trockenhefe"))).toMatchObject({ have: 1, missing: ["Weizenmehl Type 00"] });
    expect(matchRecipe(r, haveFrom("Mehl"))).toMatchObject({ missing: ["frische Hefe / Trockenhefe"] });
  });
  it("a line of several ingredients is there only when all of them are", () => {
    const r = recipe("Kuchen", ["Butter und Zucker", "Mehl"]);
    expect(matchRecipe(r, haveFrom("Butter, Mehl"))).toMatchObject({ have: 1, missing: ["Zucker"] });
    expect(matchRecipe(r, haveFrom("Butter, Zucker, Mehl"))).toMatchObject({ have: 2, missing: [] });
  });
  it('words that name no thing stay with their ingredient ("rote und gelbe Paprika")', () => {
    expect(matchRecipe(recipe("R", ["2 rote und gelbe Paprika"]), haveFrom("Paprika"))).toMatchObject({
      have: 1,
      missing: [],
    });
    expect(matchRecipe(recipe("R", ["Kirschtomaten, rote und gelbe", "Eier"]), haveFrom("Eier"))!.missing).toEqual([
      "Kirschtomaten",
    ]);
    expect(matchRecipe(recipe("R", ["Gouda oder Bergkäse, gerieben", "Eier"]), haveFrom("Eier"))!.missing).toEqual([
      "Gouda / Bergkäse",
    ]);
  });
  it("the same ingredient missing in two lines is named once", () => {
    expect(matchRecipe(recipe("R", ["1 Ei", "2 Eier", "Mehl"]), haveFrom("Mehl"))!.missing).toEqual(["Ei"]);
  });
  it("a recipe with no line fully there is not listed", () => {
    expect(matchRecipe(recipe("R", ["Butter und Zucker"]), haveFrom("Butter"))).toBeUndefined();
  });
  it("an optional group is never needed, equipment is no ingredient", () => {
    const r = recipe("Toast", [], {
      ingredients: [
        { title: "Ausstattung", ingredients: ["Toaster"] },
        { ingredients: ["2 Scheiben Toastbrot"] },
        { title: "Zum Garnieren (optional)", ingredients: ["Petersilie"] },
      ],
    });
    const m = matchRecipe(r, haveFrom("Toastbrot"))!;
    expect(m).toMatchObject({ need: 1, have: 1 });
    expect(m.skip.sort()).toEqual(["1-0", "2-0"]);
  });
  it("nothing typed in the recipe: no match", () => {
    expect(matchRecipe(soup, haveFrom("Schokolade"))).toBeUndefined();
  });
  it("works for English recipes and input", () => {
    const r = recipe("Omelette", ["3 eggs", "50 ml milk", "salt", "1 tbsp butter"]);
    expect(matchRecipe(r, haveFrom("eggs and butter"))).toMatchObject({ need: 3, have: 2, missing: ["milk"] });
  });
});

describe("ranking", () => {
  it("what can be cooked now first, then the one missing least, then the one using most of what is there", () => {
    const toast = recipe("Toast", ["Toastbrot"]);
    const r = cookFromHome([soup, pasta, toast], "Tomaten, Zwiebeln, Spaghetti, Toastbrot");
    expect(r.map((m) => m.title)).toEqual(["Toast", "Spaghetti mit Tomaten", "Tomatensuppe"]);
    expect(r[1].missing).toEqual(["Parmesan"]);
  });
  it("leaves out failure notes and discarded recipes, and nothing typed gives nothing", () => {
    expect(
      cookFromHome(
        [
          { ...pasta, importState: "fehler" },
          { ...soup, status: "verworfen" },
        ],
        "Tomaten",
      ),
    ).toEqual([]);
    expect(cookFromHome([soup, pasta], " ")).toEqual([]);
  });
});
