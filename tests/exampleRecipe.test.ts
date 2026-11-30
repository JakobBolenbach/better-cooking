import { describe, expect, it } from "vitest";
import { exampleRecipe } from "../src/exampleRecipe";
import { importState, recipeNote } from "../src/recipeNote";
import { parseRecipe } from "../src/parse";
import { makeNoteFormat, type NoteLang } from "../src/noteFormat";
import { LIMITS } from "../src/schemaorg";

const read = (lang: NoteLang) => {
  const format = makeNoteFormat(lang).format;
  const text = recipeNote(exampleRecipe(lang), { today: "2026-11-30", format });
  return { text, recipe: parseRecipe(`Recipes/${exampleRecipe(lang).title}.md`, text, 1, format.fields) };
};

describe.each(["de", "en"] as const)("example recipe (%s)", (lang) => {
  const src = exampleRecipe(lang);

  it("is complete, so the note says done", () => {
    expect(importState(src)).toBe("fertig");
    expect(src.ingredients.length).toBeLessThan(LIMITS.ingredients);
  });

  it("comes back from the plugin's own parser with everything it wrote", () => {
    const { recipe } = read(lang);
    expect(recipe.title).toBe(src.title);
    expect(recipe.description).toBe(src.description);
    expect(recipe.category).toBe(src.category);
    expect(recipe.status).toBe("ausprobieren");
    expect(recipe.importState).toBe("fertig");
    expect(recipe.timeActive).toBe(15);
    expect(recipe.timeTotal).toBe(40);
    expect(recipe.servings?.count).toBe(4);
    expect(recipe.ingredients.flatMap((g) => g.ingredients)).toHaveLength(src.ingredients.length);
    expect(recipe.steps.map((s) => s.title)).toEqual(src.steps.map((s) => s.title));
    expect(recipe.steps.map((s) => s.text)).toEqual(src.steps.map((s) => s.text));
    expect(recipe.tips).toEqual(src.tips);
    expect(recipe.findings).toBeUndefined();
  });

  it("names the ingredients of each step", () => {
    const { recipe } = read(lang);
    for (const [i, s] of recipe.steps.entries()) {
      expect(
        s.ingredients?.map((z) => z.text),
        `step ${i + 1}`,
      ).toEqual(src.steps[i].ingredients);
      // Every item names a line of the ingredient list.
      expect(
        s.ingredients?.every((z) => z.hits.length > 0),
        `step ${i + 1}`,
      ).toBe(true);
    }
  });

  it("uses the language's own field names and has no source, no image and no import way", () => {
    const { text } = read(lang);
    expect(text).toContain(lang === "de" ? "typ: rezept" : "type: recipe");
    expect(text).toMatch(lang === "de" ? /^quelle: $/m : /^source: $/m);
    expect(text).not.toMatch(/^(import_weg|import_via):/m);
    expect(text).not.toContain("![[");
  });

  it("has a step with a time the cooking mode turns into a timer", () => {
    expect(src.steps.some((s) => /\b20 (Minuten|minutes)\b/.test(s.text))).toBe(true);
  });
});

describe("example recipes", () => {
  it("are written in their own language only", () => {
    expect(exampleRecipe("de").title).not.toBe(exampleRecipe("en").title);
    expect(read("en").text).not.toMatch(/Zutaten|Schritte/);
    expect(read("de").text).not.toMatch(/## Ingredients|## Steps/);
  });
});
