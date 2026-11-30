import { describe, expect, it } from "vitest";
import { countRecipes, folderChoices, looksLikeRecipe, rankFolders, type NoteInfo } from "../src/setupFolders";
import { FIELD_PRESETS, makeNoteFormat } from "../src/noteFormat";

const recipe = (path: string, type = "recipe"): NoteInfo => ({ path, frontmatter: { type } });
const never = () => false;

describe("looksLikeRecipe", () => {
  it("reads the field type in German and English", () => {
    expect(looksLikeRecipe({ path: "a.md", frontmatter: { typ: "rezept" } })).toBe(true);
    expect(looksLikeRecipe({ path: "a.md", frontmatter: { type: "Recipe " } })).toBe(true);
    expect(looksLikeRecipe({ path: "a.md", frontmatter: { type: "meeting" } })).toBe(false);
  });
  it("reads the user's own name of the field", () => {
    const fields = makeNoteFormat("en", "type: kind").format.fields;
    expect(fields.type).toBe("kind");
    expect(looksLikeRecipe({ path: "a.md", frontmatter: { kind: "recipe" } }, fields)).toBe(true);
    expect(looksLikeRecipe({ path: "a.md", frontmatter: { kind: "recipe" } }, FIELD_PRESETS.de)).toBe(false);
  });
  it("accepts a note with an ingredients heading and no frontmatter", () => {
    expect(looksLikeRecipe({ path: "a.md", headings: ["Pancakes", "Ingredients", "Steps"] })).toBe(true);
    expect(looksLikeRecipe({ path: "a.md", headings: ["Zutaten"] })).toBe(true);
    expect(looksLikeRecipe({ path: "a.md", headings: ["Meeting", "Notes"] })).toBe(false);
    expect(looksLikeRecipe({ path: "a.md" })).toBe(false);
  });
  it("ignores a type that is not text", () => {
    expect(looksLikeRecipe({ path: "a.md", frontmatter: { type: ["recipe"] } })).toBe(false);
  });
});

describe("countRecipes", () => {
  const folders = ["Recipes", "Cooking", "Cooking/Soups", "Empty", ".obsidian", "Notes/.hidden"];
  const notes: NoteInfo[] = [
    recipe("Recipes/a.md"),
    recipe("Recipes/b.md"),
    recipe("Cooking/c.md"),
    recipe("Cooking/Soups/d.md"),
    recipe("Cooking/README.md"),
    recipe("Cooking/AGENTS.md"),
    { path: "Cooking/Shopping list.md", headings: ["Ingredients"] },
    { path: "Cooking/Diary.md", headings: ["Day"] },
    recipe("Cooking/image.png"),
    recipe(".obsidian/x.md"),
  ];
  const count = (isList: (p: string) => boolean = (p) => p === "Cooking/Shopping list.md") =>
    Object.fromEntries(countRecipes(notes, folders, isList).map((c) => [c.path, c.recipes]));

  it("counts only recipe notes directly in each folder", () => {
    expect(count()).toEqual({ Recipes: 2, Cooking: 1, "Cooking/Soups": 1, Empty: 0 });
  });
  it("leaves out list notes, README, AGENTS, other files and hidden folders", () => {
    const c = count();
    expect(c).not.toHaveProperty(".obsidian");
    expect(c).not.toHaveProperty("Notes/.hidden");
    expect(c.Cooking).toBe(1);
  });
  it("without the list note check a note with an ingredients heading counts", () => {
    expect(count(never).Cooking).toBe(2);
  });
  it("lists the top level only when it holds recipes", () => {
    expect(countRecipes([recipe("top.md")], [], never)).toEqual([{ path: "", recipes: 1 }]);
    expect(countRecipes([], [], never)).toEqual([]);
  });
});

describe("rankFolders", () => {
  const counts = [
    { path: "Empty", recipes: 0 },
    { path: "Recipes", recipes: 3 },
    { path: "Cooking", recipes: 34 },
    { path: "Baking", recipes: 3 },
  ];
  it("puts the folder with the most recipe notes first, then by name", () => {
    expect(rankFolders(counts, "Recipes").map((c) => c.path)).toEqual(["Cooking", "Recipes", "Baking", "Empty"]);
  });
  it("on equal counts the current folder comes first", () => {
    expect(
      rankFolders(counts, "Recipes")
        .slice(1, 3)
        .map((c) => c.path),
    ).toEqual(["Recipes", "Baking"]);
  });
  it("always includes the folder of the settings, also when it does not exist, among the empty ones first", () => {
    const r = rankFolders(counts, "Missing");
    expect(r.map((c) => c.path)).toEqual(["Cooking", "Baking", "Recipes", "Missing", "Empty"]);
    expect(r.find((c) => c.path === "Missing")?.recipes).toBe(0);
  });
  it("compares names without case", () => {
    expect(
      rankFolders(
        [
          { path: "b", recipes: 1 },
          { path: "A", recipes: 1 },
        ],
        "x",
      ).map((c) => c.path),
    ).toEqual(["A", "b", "x"]);
  });
  it("does not change its input", () => {
    const before = JSON.stringify(counts);
    rankFolders(counts, "Z");
    expect(JSON.stringify(counts)).toBe(before);
  });
});

describe("folderChoices", () => {
  const ranked = [
    { path: "Cooking", recipes: 34 },
    { path: "Soups", recipes: 2 },
    { path: "Notes", recipes: 0 },
    { path: "Zed", recipes: 0 },
  ];
  it("offers folders with recipes, the current folder and the default one, also when it does not exist", () => {
    expect(folderChoices(ranked, "Notes", "Recipes").map((c) => c.path)).toEqual([
      "Cooking",
      "Soups",
      "Notes",
      "Recipes",
    ]);
  });
  it("does not offer the default twice", () => {
    expect(
      folderChoices([...ranked, { path: "Recipes", recipes: 0 }], "Cooking", "Recipes").map((c) => c.path),
    ).toEqual(["Cooking", "Soups", "Recipes"]);
  });
  it("is capped, and the current and the default folder always stay", () => {
    const many = [
      ...Array.from({ length: 80 }, (_, i) => ({ path: `F${String(i).padStart(2, "0")}`, recipes: 90 - i })),
      { path: "Mine", recipes: 0 },
    ];
    const out = folderChoices(many, "Mine", "Recipes", 50);
    expect(out).toHaveLength(50);
    expect(out.map((c) => c.path)).toContain("Mine");
    expect(out.map((c) => c.path)).toContain("Recipes");
    expect(out[0].path).toBe("F00");
  });
});
