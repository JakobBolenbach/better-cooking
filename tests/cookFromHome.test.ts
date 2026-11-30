// "What can I cook?" (#198): matching what is at home against the own recipes. Self-written test recipes.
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
const cookFromHome = (rs: CookRecipe[], input: string, limit?: number) => rank(prepareRecipes(rs), input, limit);

const recipe = (title: string, lines: string[], extra: Partial<CookRecipe> = {}): CookRecipe => ({
  path: `Recipes/${title}.md`,
  title,
  ingredients: [{ ingredients: lines }],
  ...extra,
});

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
const bread = recipe("Brot", ["500 g Weizenmehl", "350 ml lauwarmes Wasser", "1 Päckchen Trockenhefe", "1 TL Salz"]);

describe("what is at home", () => {
  it("is split at commas, new lines, and, und, plus and slash", () => {
    expect(haveFrom("Tomaten, Zwiebeln\nNudeln und Sahne + Eier / Milch")).toHaveLength(6);
    expect(haveFrom("  ,\n ")).toEqual([]);
  });
  it("salt, pepper, water and cooking oil are basics, a special oil is not", () => {
    for (const l of [
      "Salz",
      "1 Prise Salz",
      "Salz und Pfeffer",
      "schwarzer Pfeffer",
      "lauwarmes Wasser",
      "2 EL Olivenöl",
      "olive oil",
    ])
      expect(isBasic(l), l).toBe(true);
    for (const l of ["Sesamöl", "Salzbutter", "Tomaten in Wasser und Salz"]) expect(isBasic(l), l).toBe(false);
  });
});

describe("a recipe against what is at home", () => {
  it("counts the needed lines; basics and optional lines are neither needed nor missing", () => {
    const m = matchRecipe(soup, haveFrom("Tomaten, Zwiebeln"))!;
    expect(m).toMatchObject({ need: 3, have: 2, missing: ["Knoblauch"] });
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
  it("a word covers a longer compound, a different kind does not", () => {
    expect(matchRecipe(bread, haveFrom("Mehl, Hefe"))).toMatchObject({ have: 2, missing: [] });
    expect(matchRecipe(bread, haveFrom("Dinkelmehl"))).toBeUndefined();
    const cake = recipe("Kuchen", ["200 ml Schlagsahne", "100 g Reibekäse", "Kirschtomaten"]);
    expect(matchRecipe(cake, haveFrom("Sahne, Käse, Tomate"))).toMatchObject({ have: 3, missing: [] });
    // A short word is only itself: "Ei" is not the end of "Brei".
    expect(matchRecipe(recipe("Brei", ["Grießbrei"]), haveFrom("Ei"))).toBeUndefined();
  });
  it("nothing typed in the recipe: no match", () => {
    expect(matchRecipe(soup, haveFrom("Schokolade"))).toBeUndefined();
  });
  it("equipment is no ingredient", () => {
    const r = recipe("Toast", [], {
      ingredients: [{ title: "Ausstattung", ingredients: ["Toaster"] }, { ingredients: ["2 Scheiben Toastbrot"] }],
    });
    expect(matchRecipe(r, haveFrom("Toastbrot"))).toMatchObject({ need: 1, have: 1 });
  });
  it("works for English recipes and input", () => {
    const r = recipe("Omelette", ["3 eggs", "50 ml milk", "salt", "1 tbsp butter"]);
    expect(matchRecipe(r, haveFrom("eggs and butter"))).toMatchObject({ need: 3, have: 2, missing: ["milk"] });
  });
});

describe("lines as recipes write them", () => {
  it("a line with alternatives is there when one of them is, and is named by them when missing", () => {
    const r = recipe("Brötchen", ["frische Hefe oder 0,8 g Trockenhefe", "500 g Weizenmehl Type 00, bis 15 % Eiweiß"]);
    expect(matchRecipe(r, haveFrom("Trockenhefe"))).toMatchObject({ have: 1, missing: ["Weizenmehl Type 00"] });
    expect(matchRecipe(r, haveFrom("Mehl"))).toMatchObject({ missing: ["frische Hefe / Trockenhefe"] });
  });
  it("a basic with a remark after a comma or a third word is still a basic", () => {
    expect(isBasic("Wasser, grobe Angabe")).toBe(true);
    expect(isBasic("Olivenöl extra vergine")).toBe(true);
  });
});

describe("ranking", () => {
  it("a large recipe that uses more of what is there beats a small one that uses one thing", () => {
    const small = recipe("Focaccia", ["500 g Mehl", "Hefe", "Rosmarin", "Tomaten"]);
    const large = recipe("Lasagne", ["Nudelplatten", "Tomaten", "Zwiebeln", "Hackfleisch", "Käse", "Milch"]);
    expect(cookFromHome([small, large], "Tomaten, Zwiebeln, Nudeln").map((m) => m.title)).toEqual([
      "Lasagne",
      "Focaccia",
    ]);
  });
  it("the recipe missing least first, then the one using most of what is there, then by title", () => {
    const r = cookFromHome([soup, pasta, bread], "Tomaten, Zwiebeln, Spaghetti");
    expect(r.map((m) => m.title)).toEqual(["Spaghetti mit Tomaten", "Tomatensuppe"]);
    expect(r[0].missing).toEqual(["Parmesan"]);
  });
  it("leaves out failure notes, and nothing typed gives nothing", () => {
    expect(cookFromHome([{ ...pasta, importState: "fehler" }], "Spaghetti")).toEqual([]);
    expect(cookFromHome([soup, pasta], " ")).toEqual([]);
  });
  it("stops at the limit", () => {
    const many = Array.from({ length: 5 }, (_, i) => recipe(`R${i}`, ["Tomaten"]));
    expect(cookFromHome(many, "Tomaten", 3)).toHaveLength(3);
  });
});
