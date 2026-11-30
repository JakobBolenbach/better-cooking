import { describe, expect, it } from "vitest";
import { onlyPeripheralSteps } from "../src/prepCheck";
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

describe("onlyPeripheralSteps", () => {
  it("is true for oven, tin and serving lines (English)", () => {
    expect(onlyPeripheralSteps(steps("Preheat the oven to 180 °C."))).toBe(true);
    expect(onlyPeripheralSteps(steps("Preheat oven to 200°C", "Line a baking tray with parchment."))).toBe(true);
    expect(onlyPeripheralSteps(steps("Serve warm, garnish with mint. Enjoy!"))).toBe(true);
    expect(onlyPeripheralSteps(steps("Heat the oven to 180 degrees."))).toBe(true);
  });

  it("is true for oven, tin and serving lines (German)", () => {
    expect(onlyPeripheralSteps(steps("Den Backofen auf 180 °C Ober-/Unterhitze vorheizen."))).toBe(true);
    expect(onlyPeripheralSteps(steps("Ofen vorheizen.", "Das Backblech mit Backpapier auslegen."))).toBe(true);
    expect(onlyPeripheralSteps(steps("Warm servieren und mit Minze garnieren. Guten Appetit!"))).toBe(true);
  });

  it("is false for short real steps, also without a named ingredient", () => {
    expect(onlyPeripheralSteps(steps("Mix everything, bake 20 minutes."))).toBe(false);
    expect(onlyPeripheralSteps(steps("Alles verrühren, 20 Minuten backen."))).toBe(false);
    expect(onlyPeripheralSteps(steps("Preheat the oven to 180 °C and bake for 20 minutes."))).toBe(false);
    expect(onlyPeripheralSteps(steps("Den Ofen vorheizen und den Teig hineinschieben."))).toBe(false);
    expect(onlyPeripheralSteps(steps("Preheat the oven.", "Whisk the eggs with the sugar."))).toBe(false);
    expect(onlyPeripheralSteps(steps("Heat the oil in a pan."))).toBe(false);
  });

  it("is false without steps (another case)", () => {
    expect(onlyPeripheralSteps([])).toBe(false);
    expect(onlyPeripheralSteps(steps("  "))).toBe(false);
  });
});

describe("a recipe whose preparation is only in the video (#220)", () => {
  const issue = recipe("Preheat the oven to 180 °C.", "Line a baking tray.");

  it("is partial, not finished", () => {
    expect(importState(issue)).toBe("teilweise");
    expect(importState(recipe("Mix flour, eggs and sugar.", "Bake 20 minutes."))).toBe("fertig");
    expect(importState(recipe("Mix everything, bake 20 minutes."))).toBe("fertig");
  });

  it("says so for a social post, in both languages", () => {
    const e = note(issue, { format: en, fromText: true, post: true });
    expect(e).toContain("import: partial");
    expect(e).toContain('import_error: "The preparation is shown only in the video."');
    const d = note(recipe("Den Ofen vorheizen."), { format: de, fromText: true, post: true });
    expect(d).toContain("import: teilweise");
    expect(d).toContain("Die Zubereitung steht nur im Video.");
  });

  it("uses the existing 'no steps' reason for a page or a text", () => {
    expect(note(issue, { format: en })).toContain("The page contains no steps.");
    expect(note(recipe("Ofen vorheizen."), { format: de, fromText: true })).toContain(
      "Der Text enthält keine Schritte.",
    );
  });

  it("keeps a normal recipe finished, without error line content", () => {
    const text = note(recipe("Preheat the oven.", "Mix everything, bake 20 minutes."), { format: en, post: true });
    expect(text).toContain("import: done");
    expect(text).toMatch(/import_error:\s*\n/);
  });

  it("closes a first version without improvement as partial too", () => {
    const first = note(issue, { format: en, fromText: true, post: true, job: "rz-1" });
    const closed = closeUnimproved(first, "rz-1", "It timed out.", en);
    expect(closed).toContain("import: partial");
    expect(parseRecipe("x.md", closed ?? "").importState).toBe("teilweise");
  });
});
