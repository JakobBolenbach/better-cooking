// A text that begins with a backtick must never leave inline code active (#238 review, security): after `defuseInline` no escape is
// taken off again, for the catalog title and for the group title, step title and step ingredient lines of an import.
import { describe, expect, it } from "vitest";
import { stepsAsData } from "../src/stepIngredients";
import { parseRecipe } from "../src/parse";
import { applyDraft } from "../src/recipeEdit";
import { draftOfText } from "../src/recipeDraft";
import { recipeNote } from "../src/recipeNote";
import { makeNoteFormat } from "../src/noteFormat";
import { formatCatalog } from "../src/priceCatalogWrite";
import type { PriceCatalog } from "../src/priceCatalog";

const HOSTILE = "`$= dv.pages() //`";
/** A backtick behind an even number of backslashes (none included) opens or closes inline code. */
const active = (text: string): boolean => /(^|[^\\])(\\\\)*`/.test(text);
/** The lines of the fixed template have backticks of their own (format hints): only lines that differ from a note without the text count. */
const hostileLines = (text: string, plain: string): string[] =>
  text.split("\n").filter((l) => !plain.split("\n").includes(l));
const linesWith = (note: string, part: string): string[] => note.split("\n").filter((l) => l.includes(part));

describe("a text with a leading backtick", () => {
  const fmt = makeNoteFormat("en").format;
  const recipe = {
    title: HOSTILE,
    ingredients: ["1 Egg"],
    ingredientGroups: [{ title: HOSTILE, ingredients: ["1 Egg"] }],
    steps: [{ title: HOSTILE, text: "Whisk.", ingredients: [HOSTILE, `${HOSTILE} x`] }],
    images: [],
  };
  const note = recipeNote(recipe, { today: "2026-11-26", format: fmt });

  it("leaves no backtick active on any line of the whole note, the heading included", () => {
    expect(note).toContain("# \\`$= dv.pages() //\\`");
    const plain = recipeNote(
      {
        ...recipe,
        title: "T",
        ingredientGroups: [{ title: "G", ingredients: ["1 Egg"] }],
        steps: [{ title: "S", text: "Whisk.", ingredients: ["x"] }],
      },
      { today: "2026-11-26", format: fmt },
    );
    const own = hostileLines(note, plain);
    expect(own.length).toBeGreaterThanOrEqual(5);
    for (const l of own) expect(active(l), l).toBe(false);
  });
  it("leaves no backtick active in the note for group title, step title and ingredient lines", () => {
    const lines = linesWith(note, "dv.pages");
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const l of lines) expect(active(l), l).toBe(false);
  });
  it("keeps the leading backtick escaped in the written line (the escape is never taken off)", () => {
    expect(note).toContain("   - Ingredients: \\`$= dv.pages() //\\`,");
    expect(note).toMatch(/\*\*\\`\$= dv\.pages\(\) \/\/\\`\*\*/);
  });
  it("reads the step ingredients back as data without the tick escape, and writing them again gives the same lines (#288)", () => {
    const back = parseRecipe("x.md", note, 0, fmt.fields);
    const items = stepsAsData(back.steps)[0].ingredients ?? [];
    expect(items).toEqual([HOSTILE, `${HOSTILE} x`]);
    const again = recipeNote(
      { ...recipe, steps: [{ text: "Whisk.", ingredients: items }] },
      { today: "2026-11-26", format: fmt },
    );
    for (const l of linesWith(again, "dv.pages")) expect(active(l), l).toBe(false);
    expect(linesWith(again, "Ingredients:")).toEqual(linesWith(note, "Ingredients:"));
  });
  it("survives the editor: changing the step ingredients leaves no backtick active, and nothing is lost on a second pass", () => {
    const base = draftOfText(note, fmt.fields);
    const step = (d: typeof base) => d.steps[0];
    const next = structuredClone(base);
    step(next).ingredients = `${step(base).ingredients}, Salt`;
    const opts = { format: fmt, today: "2026-12-01" };
    const r = applyDraft(note, base, next, opts);
    if (!r.ok) throw new Error(JSON.stringify(r));
    for (const l of hostileLines(r.text, note)) expect(active(l), l).toBe(false);
    // a second pass over what the first one wrote
    const base2 = draftOfText(r.text, fmt.fields);
    const next2 = structuredClone(base2);
    step(next2).ingredients = `${step(base2).ingredients}, Pepper`;
    const r2 = applyDraft(r.text, base2, next2, opts);
    if (!r2.ok) throw new Error(JSON.stringify(r2));
    for (const l of hostileLines(r2.text, note)) expect(active(l), l).toBe(false);
    expect(r2.text).toContain("\\`$= dv.pages() //\\`, \\`$= dv.pages() //\\` x, Salt, Pepper");
  });
  it("a literal backslash before a backtick is not changed by two editor passes", () => {
    const n = recipeNote(
      { ...recipe, steps: [{ text: "Whisk.", ingredients: ["a\\`b"] }] },
      { today: "2026-11-26", format: fmt },
    );
    const line = (t: string) => t.split("\n").find((l) => l.includes("Ingredients:") && l.startsWith("   -")) ?? "";
    const opts = { format: fmt, today: "2026-12-01" };
    let text = n;
    for (const add of ["X", "Y"]) {
      const base = draftOfText(text, fmt.fields);
      const next = structuredClone(base);
      next.steps[0].ingredients = `${base.steps[0].ingredients}, ${add}`;
      const r = applyDraft(text, base, next, opts);
      if (!r.ok) throw new Error(JSON.stringify(r));
      text = r.text;
      expect(line(text).startsWith(line(n))).toBe(true);
    }
    expect(line(text)).toBe(`${line(n)}, X, Y`);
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
