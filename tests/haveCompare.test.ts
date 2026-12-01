// What the own AI read differently from the plugin (#264): compared by ingredient identity, so a spelling alone is no difference.
import { beforeEach, describe, expect, it } from "vitest";
import { compareReadings, isWeakReading, readingKey, readingLine } from "../src/haveCompare";
import { setLanguage } from "../src/i18n";

beforeEach(() => setLanguage("de"));

describe("compareReadings", () => {
  it("treats a spelling change as the same ingredient", () => {
    expect(compareReadings(["Tomaten", "Eier"], ["Tomate", "Ei"])).toEqual({ added: [], dropped: [] });
  });
  it("lists what the AI added and what it left out", () => {
    expect(compareReadings(["Tomaten", "Sahne"], ["Tomate", "Ei", "Butter"])).toEqual({
      added: ["Ei", "Butter"],
      dropped: ["Sahne"],
    });
  });
  it("has a key for a name the ingredient rules empty", () => {
    expect(readingKey("Tomaten")).toBe(readingKey("Tomate"));
    expect(readingKey("  Xyz ")).not.toBe("");
  });
});

describe("readingLine", () => {
  it("says the same, more, and less, in the UI language", () => {
    expect(readingLine({ added: [], dropped: [] })).toBe("Deine KI liest dasselbe wie das Plugin.");
    expect(readingLine({ added: ["Ei", "Butter"], dropped: [] })).toBe(
      "Deine KI hat 2 Zutaten mehr erkannt: Ei, Butter.",
    );
    expect(readingLine({ added: ["Ei"], dropped: [] })).toBe("Deine KI hat 1 Zutat mehr erkannt: Ei.");
    expect(readingLine({ added: ["Ei"], dropped: ["Sahne"] })).toBe(
      "Deine KI hat 1 Zutat mehr erkannt: Ei. Sie hat weggelassen: Sahne.",
    );
    setLanguage("en");
    expect(readingLine({ added: [], dropped: ["cream"] })).toBe(
      "Your AI found no more ingredients and left out: cream.",
    );
  });
  it("cuts a long list", () => {
    const added = Array.from({ length: 12 }, (_, n) => `Zutat${n}`);
    expect(readingLine({ added, dropped: [] })).toContain("Zutat7 …");
    expect(readingLine({ added, dropped: [] })).not.toContain("Zutat8");
  });
});

describe("isWeakReading", () => {
  it("is weak with nothing found, or one item in a long text", () => {
    expect(isWeakReading("ich weiß nicht", [])).toBe(true);
    expect(isWeakReading("ich habe wohl noch eine Tomate da", ["Tomate"])).toBe(true);
  });
  it("is not weak for a list or a short text", () => {
    expect(isWeakReading("Tomaten, Eier, Butter", ["Tomaten", "Eier", "Butter"])).toBe(false);
    expect(isWeakReading("Eier", ["Eier"])).toBe(false);
  });
});
