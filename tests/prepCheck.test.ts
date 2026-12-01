import { describe, expect, it } from "vitest";
import { hasPreparation, onlyPeripheralSteps } from "../src/prepCheck";
import { recipeFromText } from "../src/textRecipe";
import { captionIsRecipe, socialPlan } from "../src/socialFlow";
import { textOutcome } from "../src/socialOutcome";
import { importState, recipeNote } from "../src/recipeNote";
import { makeNoteFormat } from "../src/noteFormat";
import { closeUnimproved } from "../src/improve";
import { readProposal } from "../src/improveProposal";
import { parseRecipe } from "../src/parse";
import type { SchemaRecipe } from "../src/schemaorg";

const steps = (...t: string[]) => t.map((text) => ({ text }));
const recipe = (...t: string[]): SchemaRecipe => ({
  title: "Testkuchen",
  ingredients: ["200 g flour", "2 eggs", "100 g sugar"],
  steps: steps(...t),
  images: [],
});
const en = makeNoteFormat("en").format;
const de = makeNoteFormat("de").format;
const note = (r: SchemaRecipe, o = {}) => recipeNote(r, { today: "2026-01-01", ...o });

const REAL = [
  "Preheat the grill, brush the steaks with oil and grill 4 minutes per side.",
  "Line a dish with ladyfingers, cover with mascarpone cream and refrigerate overnight.",
  "Plate the burrata, top with tomatoes and drizzle with olive oil.",
  "Heat the oven to 200°C and toast the bread, then top with avocado.",
  "Backofen auf 200 °C vorheizen, Kartoffeln schälen, würfeln und auf dem Blech 30 Minuten garen.",
  "Die Form mit Löffelbiskuits auslegen und mit der Creme bedecken, über Nacht kühlen.",
  "Heißluftfritteuse auf 200 Grad, Pommes 15 Minuten.",
  "Oven 200 °C, 25 min.",
  "Mix everything, bake 20 minutes.",
  "Alles verrühren, 20 Minuten backen.",
  "Preheat the oven to 180 °C and bake for 20 minutes.",
  "Den Ofen vorheizen und den Teig hineinschieben.",
  "Heat the oil in a pan.",
  "Den Kuchen überbacken.",
  "Verwöhne dich: Crème fraîche verrühren.",
  "Alles in einer Bowl anrichten.",
  "Burrata auf den Tomaten anrichten.",
  "Richte alles auf einem Brett an.",
  "Plate everything up.",
  "Serve over ice with a lime wedge.",
  "Den gekochten Reis mit dem Lachs in einer Schale anrichten.",
  "Form mit Löffelbiskuits belegen.",
];
const PERIPHERAL = [
  "Preheat the oven to 180 °C.",
  "Heat oven to 200°C",
  "Preheat the oven to 180°C (fan 160°C/350°F/gas 4), line a baking tray with parchment.",
  "Serve warm, garnish with mint. Enjoy!",
  "Den Backofen auf 180 °C Ober-/Unterhitze vorheizen.",
  "Heize den Ofen auf 180 Grad vor.",
  "Den Backofen auf 180 Grad stellen.",
  "Den Backofen auf 180 Grad einstellen.",
  "Ofen vorheizen. Das Backblech mit Backpapier auslegen.",
  "Mit Reis servieren.",
  "Auf Tellern anrichten.",
  "Lasst es euch schmecken!",
  "Warm servieren und mit Minze garnieren. Guten Appetit!",
  "🔥 Schritt 1: Backofen auf 200 Grad vorheizen 👩‍🍳",
  "Preheat the air fryer to 200°C. #airfryer #yum",
  "Grease and line a 20 cm tin.",
  "Form fetten und bemehlen.",
  "Line a 23cm tin. Line a 9x13 inch pan. Line a 30 x 40 cm tray with baking paper.",
  "Grease a 900g loaf tin.",
  "Das Backblech mit Backpapier belegen.",
  "Serviert mit Reis.",
  "Zum Schluss warm servieren.",
  "Den Rest seht ihr im Video.",
  "Full recipe in the video!",
  "Zubereitung im Video",
];

const FLOUR = ["200 g flour", "2 eggs", "100 g sugar"];

const caption = (step: string) => `Zutaten:\n- 200 g Mehl\n- 2 Eier\n- 100 g Zucker\n\nZubereitung:\n1. ${step}`;
const read = (step: string) => recipeFromText(caption(step), { caption: true });

describe("onlyPeripheralSteps", () => {
  it("is false for real preparation, also when short or without a named ingredient", () => {
    for (const t of REAL) expect(onlyPeripheralSteps(steps(t)), t).toBe(false);
  });

  it("is true for oven, tin and serving lines in English and German", () => {
    for (const t of PERIPHERAL) expect(onlyPeripheralSteps(steps(t)), t).toBe(true);
    expect(onlyPeripheralSteps(steps("Preheat oven to 200°C", "Line a baking tray with parchment."))).toBe(true);
  });

  it("is false for a clause that names an ingredient of the recipe", () => {
    expect(onlyPeripheralSteps(steps("Serve with rice."), ["200 g rice"])).toBe(false);
    expect(onlyPeripheralSteps(steps("Serve with rice."), FLOUR)).toBe(true);
    expect(onlyPeripheralSteps(steps("Mit Reis servieren."), ["200 g Reis"])).toBe(false);
  });

  it("is false without steps (another case) and for unknown text", () => {
    expect(onlyPeripheralSteps([])).toBe(false);
    expect(onlyPeripheralSteps(steps("  "))).toBe(false);
    expect(onlyPeripheralSteps(steps("Voorverwarmen en mengen."))).toBe(false);
  });
});

describe("hasPreparation", () => {
  it("is the one question: text, and more than oven, tin and serving", () => {
    expect(hasPreparation([])).toBe(false);
    expect(hasPreparation(steps("👍", "3"))).toBe(false);
    expect(hasPreparation(steps("Preheat the oven."))).toBe(false);
    expect(hasPreparation(steps("Preheat the oven.", "Mix and bake."))).toBe(true);
    expect(hasPreparation(steps("Serve with rice."), ["rice"])).toBe(true);
  });

  it("does not turn a recipe with an empty step into partial with an empty reason", () => {
    const r = recipe("Mix everything, bake 20 minutes.", "🔥");
    expect(importState(r)).toBe("fertig");
  });
});

describe("through the caption reading (the real path)", () => {
  it("keeps real recipes finished", () => {
    for (const t of REAL) {
      const r = read(t);
      expect(r?.steps.length, t).toBeGreaterThan(0);
      expect(importState(r!), t).toBe("fertig");
      expect(captionIsRecipe(r), t).toBe(true);
    }
  });

  it("marks oven and serving lines as partial and not as a complete caption", () => {
    for (const t of PERIPHERAL) {
      const r = read(t);
      expect(importState(r!), t).toBe("teilweise");
      expect(captionIsRecipe(r), t).toBe(false);
    }
  });

  it("follows the links of the post for an oven-only caption, not for a real one", () => {
    const page = { text: "x", links: ["https://example.org/rezept"] };
    expect(socialPlan(page, read("Preheat the oven to 180 °C.")).links).toEqual(["https://example.org/rezept"]);
    expect(socialPlan(page, read("Mix everything, bake 20 minutes.")).links).toEqual([]);
  });

  it("goes on to the links of the post, and a first version is still written", () => {
    const r = read("Preheat the oven to 180 °C.");
    expect(textOutcome(r, { fallback: true, ai: false })).toBe("none");
    expect(textOutcome(r, { run: true, fallback: true, ai: false })).toBe("firstVersion");
  });
});

describe("a recipe whose preparation is not in the text (#220)", () => {
  const issue = recipe("Preheat the oven to 180 °C.", "Line a baking tray.");

  it("is partial with one reason on every path, in both languages", () => {
    expect(importState(issue)).toBe("teilweise");
    for (const o of [{}, { fromText: true }]) {
      expect(note(issue, { format: en, ...o })).toContain(
        'import_error: "The steps only cover oven, tin or serving; the preparation is missing (in posts often only in the video)."',
      );
    }
    const d = note(recipe("Den Ofen vorheizen."), { format: de, fromText: true });
    expect(d).toContain("import: teilweise");
    expect(d).toContain("Die Schritte nennen nur Ofen, Form oder Servieren, die Zubereitung fehlt");
  });

  it("keeps a normal recipe finished, without error line content", () => {
    const text = note(recipe("Preheat the oven.", "Mix everything, bake 20 minutes."), { format: en });
    expect(text).toContain("import: done");
    expect(text).toMatch(/import_error:\s*\n/);
  });

  it("closes a first version without improvement as partial with the same reason", () => {
    const first = note(issue, { format: en, fromText: true, job: "rz-1" });
    const closed = closeUnimproved(first, "rz-1", "It timed out.", en);
    expect(closed).toContain("import: partial");
    expect(closed).toContain("the preparation is missing");
    expect(parseRecipe("x.md", closed ?? "").importState).toBe("teilweise");
  });
});

describe("readProposal (#220)", () => {
  const job = "rz-abc123-wxyz";
  const text = (state: string, steps: string, error = "") =>
    `---\ntyp: recipe\nimport: ${state}\nimport_error: ${error}\nauftrag: ${job}\n---\n# T\n\n## Ingredients\n- 200 g flour\n\n## Steps\n${steps}\n`;
  const read = (t: string) => readProposal(t, en.fields, `Verbesserungen/${job}.md`, en);

  it("marks a proposal with only oven steps as partial and gives the reason", () => {
    const p = read(text("done", "1. Preheat the oven to 180 °C."));
    expect(p.state).toBe("teilweise");
    expect(p.error).toContain("the preparation is missing");
  });

  it("gives a reason when the processor says partial without one, and keeps its own reason", () => {
    expect(read(text("partial", "1. Mix and bake.")).error).toBeUndefined();
    expect(read(text("partial", "")).error).toContain("no steps");
    expect(read(text("partial", "1. Mix.", "Only a caption")).error).toBe("Only a caption");
  });

  it("keeps a real proposal finished", () => {
    expect(read(text("done", "1. Mix everything, bake 20 minutes.")).state).toBe("fertig");
  });
});
