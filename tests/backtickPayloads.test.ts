// Issue #288: text is never transformed after it has been defused (clean first, defuse last). Payloads whose backslashes
// would turn an odd run before a backtick into an even one when a character between them is removed afterwards.
import { describe, expect, it } from "vitest";
import { guessedItems, stepsAsData } from "../src/stepIngredients";
import { inertTicks } from "../src/lineEscape";
import { parseRecipe } from "../src/parse";
import { recipeNote } from "../src/recipeNote";
import { makeNoteFormat } from "../src/noteFormat";

const fmt = makeNoteFormat("en").format;
const opts = { today: "2026-12-01", format: fmt };
/** A backtick behind an even number of backslashes (none included) opens or closes inline code. */
const active = (text: string): boolean => /(^|[^\\])(\\\\)*`/.test(text);

/** Step name from JSON-LD with `*` between the backslash and the backtick: removing it afterwards left `\\``. */
const STAR = "\\*`$= dv.pages() //`\\*`";
const PAREN = "\\(`$= dv.pages() //`";
const PAYLOADS = [STAR, PAREN, "`x`", "\\`x\\`", "\\\\`x", "*`a*`", "(`a(`", "a:`b`:"];

const recipe = (t: string) => ({
  title: t,
  ingredients: ["1 Egg"],
  ingredientGroups: [{ title: t, ingredients: [`1 Egg ${t}`] }],
  steps: [{ title: t, text: `Whisk ${t}`, ingredients: [t, `${t} x`] }],
  images: [],
});

describe("whole note invariant (#288)", () => {
  for (const t of PAYLOADS) {
    it(`no backtick is active on any line for ${JSON.stringify(t)}`, () => {
      const note = recipeNote(recipe(t), opts);
      const plain = recipeNote(recipe("Plain"), opts).split("\n");
      const own = note.split("\n").filter((l) => !plain.includes(l));
      expect(own.length).toBeGreaterThan(3);
      for (const l of own) expect(active(l), l).toBe(false);
    });
  }
  it("the star payload does not leave an even run before the backtick in the step title", () => {
    const note = recipeNote(recipe(STAR), opts);
    const line = note.split("\n").find((l) => l.startsWith("1. "));
    expect(line && active(line)).toBe(false);
  });
});

describe("guessedItems with a group title (#288)", () => {
  const groups = (title: string) => [
    { title, ingredients: ["100 g Butter"] },
    { title: "Other", ingredients: ["50 g Butter"] },
  ];
  for (const t of [PAREN, "(`x(`", "\\\\(`x"]) {
    it(`leaves no active backtick for ${JSON.stringify(t)}`, () => {
      const out = guessedItems([{ text: "Melt the butter." }], groups(t)).flat();
      expect(out.length).toBeGreaterThan(0);
      for (const x of out) expect(active(x), x).toBe(false);
    });
  }
  it("leaves harmless titles as they were", () => {
    expect(guessedItems([{ text: "Melt the butter." }], groups("Sauce (hot)")).flat()[0]).toBe("Butter (Sauce hot)");
  });
});

describe("inertTicks", () => {
  it("adds a backslash only before a backtick behind an even run", () => {
    expect(inertTicks("a`b")).toBe("a\\`b");
    expect(inertTicks("a\\`b")).toBe("a\\`b");
    expect(inertTicks("a\\\\`b")).toBe("a\\\\\\`b");
    expect(inertTicks("a\\\\\\`b")).toBe("a\\\\\\`b");
  });
});

describe("stepsAsData round trip (#288)", () => {
  // An item that starts with a backslash and a block marker is read like one the editor escaped (`readItem`); that is a
  // separate, harmless difference, so the round trip uses payloads that do not start that way.
  for (const t of PAYLOADS.map((x) => `x ${x}`)) {
    it(`writing the read steps again changes nothing for ${JSON.stringify(t)}`, () => {
      const first = recipeNote(recipe(t), opts);
      const back = parseRecipe("x.md", first, 0, fmt.fields);
      const again = recipeNote({ ...recipe(t), steps: stepsAsData(back.steps) }, opts);
      const second = parseRecipe("x.md", again, 0, fmt.fields);
      const lines = (n: string) => n.split("\n").filter((l) => /^\d+\. |^ +- Ingredients:/.test(l));
      expect(lines(again)).toEqual(lines(first));
      expect(second.steps).toEqual(back.steps);
    });
  }
});
