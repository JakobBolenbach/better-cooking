// A text that begins with a backtick must never leave inline code active (#238 review, security): after `defuseInline` no escape is
// taken off again, for the catalog title and for the group title, step title and step ingredient lines of an import.
import { describe, expect, it } from "vitest";
import { stepsAsData } from "../src/stepIngredients";
import { parseRecipe } from "../src/parse";
import { recipeNote } from "../src/recipeNote";
import { makeNoteFormat } from "../src/noteFormat";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { PriceCatalog } from "../src/priceCatalog";

const HOSTILE = "`$= dv.pages() //`";
/** A backtick behind an even number of backslashes (none included) opens or closes inline code. */
const active = (text: string): boolean => /(^|[^\\])(\\\\)*`/.test(text);
const linesWith = (note: string, part: string): string[] => note.split("\n").filter((l) => l.includes(part));

describe("a text with a leading backtick", () => {
  const fmt = makeNoteFormat("en").format;
  const recipe = {
    title: "T",
    ingredients: ["1 Egg"],
    ingredientGroups: [{ title: HOSTILE, ingredients: ["1 Egg"] }],
    steps: [{ title: HOSTILE, text: "Whisk.", ingredients: [HOSTILE, `${HOSTILE} x`] }],
    images: [],
  };
  const note = recipeNote(recipe, { today: "2026-11-26", format: fmt });

  it("leaves no backtick active in the note for group title, step title and ingredient lines", () => {
    const lines = linesWith(note, "dv.pages");
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const l of lines) expect(active(l), l).toBe(false);
  });
  it("keeps the leading backtick escaped in the written line (the escape is never taken off)", () => {
    expect(note).toContain("   - Ingredients: \\`$= dv.pages() //\\`,");
    expect(note).toMatch(/\*\*\\`\$= dv\.pages\(\) \/\/\\`\*\*/);
  });
  it("reads the step ingredients back as they were", () => {
    const back = parseRecipe("x.md", note, 0, fmt.fields);
    expect(stepsAsData(back.steps)[0].ingredients).toEqual([HOSTILE, `${HOSTILE} x`]);
  });
  it("leaves no backtick active in the catalog note, title included", () => {
    const c: PriceCatalog = { header: { chain: "aldi-nord", sources: [], misses: [] }, offers: [], regular: [] };
    for (const lang of ["en", "de"] as const) {
      const text = formatCatalog(c, HOSTILE, lang);
      const lines = linesWith(text, "dv.pages");
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) expect(active(l), l).toBe(false);
    }
  });
});
