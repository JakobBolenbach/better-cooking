// Issue #288: text is never transformed after it has been defused (clean first, defuse last). Payloads whose backslashes
// would turn an odd run before a backtick into an even one when a character between them is removed afterwards.
import { describe, expect, it } from "vitest";
import { guessedItems, stepsAsData } from "../src/stepIngredients";
import { texts } from "../src/translate";
import { schemaFromRecipe } from "../src/improveProposal";
import { updatedNote } from "../src/refetch";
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
/** What `defuseInline` keeps out of a line, also with the characters a bracket removal would have glued together. */
const live = (text: string): string[] =>
  [/\[\[/, /\]\]/, /\]\(/, /<[a-z!/?%]/i, /%%/, /::/, /\b(obsidian|javascript|data|file):/i]
    .filter((r) => r.test(text))
    .map(String);
const GLUE = ["![([x])]", "<(img src=https://t.example/p.gif)>", "k:(: v", "%(%", "[(]x[)]", "[(]([)]x"];
const COLON = ["Prep::", "a: :", "a:: ", "x:\u200b:"];
const PAYLOADS = [...COLON, STAR, PAREN, "`x`", "\\`x\\`", "\\\\`x", "*`a*`", "(`a(`", "a:`b`:"];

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
  for (const t of [PAREN, "(`x(`", "\\\\(`x", ...GLUE]) {
    it(`leaves nothing active for ${JSON.stringify(t)}`, () => {
      const out = guessedItems([{ text: "Melt the butter." }], groups(t)).flat();
      expect(out.length).toBeGreaterThan(0);
      for (const x of out) {
        expect(active(x), x).toBe(false);
        expect(live(x), x).toEqual([]);
      }
    });
  }
  it("leaves harmless titles as they were", () => {
    expect(guessedItems([{ text: "Melt the butter." }], groups("Sauce (hot)")).flat()[0]).toBe("Butter (Sauce hot)");
  });
  it("takes a title that a note holds (tick escape) back to data first", () => {
    expect(guessedItems([{ text: "Melt the butter." }], groups("a \\`b")).flat()[0]).toBe("Butter (a \\`b)");
  });
});

describe("the step and group title in the whole note (#288)", () => {
  for (const t of [...COLON, ...GLUE]) {
    it(`keeps ${JSON.stringify(t)} out of dataview fields and markup in the title lines`, () => {
      const note = recipeNote(recipe(t), opts);
      const step = note.split("\n").find((l) => l.startsWith("1. ")) ?? "";
      expect(live(step), step).toEqual([]);
      expect(live(step.replace(/\*\*/g, "")), step).toEqual([]);
    });
  }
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

describe("one boundary from note to data (#288)", () => {
  const body = (t: string) => `x ${t}`;
  const note = (t: string) => recipeNote({ ...recipe(body(t)), description: body(t), tips: [body(t)] }, opts);
  const keep = (n: string) => n.split("\n").filter((l) => !/^(created|import|source)/.test(l));
  for (const t of [STAR, PAREN, "`x`", "\\`x"]) {
    it(`schemaFromRecipe does not add backslashes for ${JSON.stringify(t)}`, () => {
      const first = note(t);
      const back = parseRecipe("x.md", first, 0, fmt.fields);
      expect(keep(recipeNote(schemaFromRecipe(back), opts))).toEqual(keep(first));
    });
    it(`texts hands the translator data and the note stays the same for ${JSON.stringify(t)}`, () => {
      const first = note(t);
      const back = parseRecipe("x.md", first, 0, fmt.fields);
      const x = texts(back);
      expect(x.title).toBe(body(t));
      expect(x.groups[0].ingredients[0]).toBe(`1 Egg ${body(t)}`);
      // (a comma in a payload splits an item when read; the joined text is what counts)
      expect(x.steps[0].ingredients?.join(", ")).toBe(`${body(t)}, ${body(t)} x`);
      expect(x.tips).toEqual([body(t)]);
    });
    it(`fetching again keeps the lines of a step as they were for ${JSON.stringify(t)}`, () => {
      const first = note(t);
      const fresh = { ...recipe(body(t)), steps: [{ title: body(t), text: `Whisk ${body(t)}` }] };
      const out = updatedNote(first, fresh, { today: "2026-12-02", format: fmt, keep: [] });
      const own = (n: string) => n.split("\n").filter((l) => /^ +- Ingredients:/.test(l));
      expect(own(out)).toEqual(own(first));
    });
  }
});
