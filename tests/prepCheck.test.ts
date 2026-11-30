import { describe, expect, it } from "vitest";
import { onlyPeripheralSteps } from "../src/prepCheck";
import { recipeFromText } from "../src/textRecipe";
import { captionIsRecipe } from "../src/socialFlow";
import { textOutcome } from "../src/socialOutcome";
import { importState, recipeNote } from "../src/recipeNote";
import { makeNoteFormat } from "../src/noteFormat";
import { closeUnimproved } from "../src/improve";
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
];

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

  it("is false without steps (another case) and for unknown text", () => {
    expect(onlyPeripheralSteps([])).toBe(false);
    expect(onlyPeripheralSteps(steps("  "))).toBe(false);
    expect(onlyPeripheralSteps(steps("Voorverwarmen en mengen."))).toBe(false);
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
