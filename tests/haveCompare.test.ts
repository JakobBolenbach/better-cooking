// What the own AI read differently from the plugin (#264): compared by ingredient identity, so a spelling alone is no difference.
import { beforeEach, describe, expect, it } from "vitest";
import { compareReadings, readingKey, readingLine } from "../src/haveCompare";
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
  it("says nothing for the same, and more and less, in the UI language", () => {
    expect(readingLine({ added: [], dropped: [] })).toBe("");
    expect(readingLine({ added: ["Ei", "Butter"], dropped: [] })).toBe(
      "Deine KI hat 2 Zutaten mehr erkannt: Ei, Butter.",
    );
    expect(readingLine({ added: ["Ei"], dropped: [] })).toBe("Deine KI hat 1 Zutat mehr erkannt: Ei.");
    expect(readingLine({ added: ["Ei"], dropped: ["Sahne"] })).toBe(
      "Deine KI hat 1 Zutat mehr erkannt: Ei. Sie hat weggelassen: Sahne.",
    );
    setLanguage("en");
    expect(readingLine({ added: [], dropped: ["cream"] })).toBe("Your AI left out: cream.");
    // A name the user took away is not "left out" by the AI.
    expect(readingLine({ added: [], dropped: ["Creams"] }, new Set([readingKey("cream")]))).toBe("");
  });
  it("cuts a long list", () => {
    const added = Array.from({ length: 12 }, (_, n) => `Zutat${n}`);
    expect(readingLine({ added, dropped: [] })).toContain("Zutat7 …");
    expect(readingLine({ added, dropped: [] })).not.toContain("Zutat8");
  });
});
