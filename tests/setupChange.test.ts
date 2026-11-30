import { beforeEach, describe, expect, it } from "vitest";
import { setLanguage } from "../src/i18n";
import { aiLine, CHANGE_STEPS, changeFacts, changeLine, type ChangeFacts } from "../src/setupChange";

// The rows of the page "Setup" (#219) and the one short line each shows (pure).
const facts = (over: Partial<ChangeFacts> = {}): ChangeFacts => ({
  ai: { preset: "gemini", model: "gemini-3.5-flash-lite", ready: true, keySaved: true },
  way: "ai",
  folder: "Recipes",
  folderExists: true,
  total: 21,
  ...over,
});

describe("the lines of the page Setup", () => {
  beforeEach(() => setLanguage("en"));
  it("the rows are the AI, the way of importing and the folder; the language has none (it saves at once)", () => {
    expect(CHANGE_STEPS.map((r) => r.step)).toEqual(["ai", "imports", "recipes"]);
  });
  it("AI: provider and model", () => {
    expect(changeLine("ai", facts())).toBe("Google Gemini · gemini-3.5-flash-lite");
  });
  it("AI: without a model the suggestion counts, a local one needs no key", () => {
    expect(aiLine({ preset: "gemini", model: " ", ready: true, keySaved: true })).toBe(
      "Google Gemini · gemini-3.5-flash-lite",
    );
    expect(aiLine({ preset: "lmstudio", model: "", ready: true, keySaved: false })).toBe("LM Studio (local)");
  });
  it("AI: not set up says so; a saved key that is not usable yet still names the provider", () => {
    expect(aiLine({ preset: "openai", model: "gpt", ready: false, keySaved: false })).toBe("No own AI set up");
    expect(aiLine({ preset: "openai", model: "gpt", ready: false, keySaved: true })).toBe("OpenAI · gpt");
  });
  it("the way of importing by the name of its card", () => {
    expect(changeLine("imports", facts({ way: "ai" }))).toBe("Your own AI");
    expect(changeLine("imports", facts({ way: "none" }))).toBe("Without AI");
    expect(changeLine("imports", facts({ way: "processor" }))).toBe("Claude or GitHub");
  });
  it("the folder with its recipes", () => {
    expect(changeLine("recipes", facts())).toBe("Recipes (21 recipes)");
    expect(changeLine("recipes", facts({ total: 1 }))).toBe("Recipes (1 recipe)");
    expect(changeLine("recipes", facts({ total: 0 }))).toBe("Recipes (empty)");
  });
  it("German", () => {
    setLanguage("de");
    expect(changeLine("recipes", facts({ folder: "Rezepte" }))).toBe("Rezepte (21 Rezepte)");
    expect(changeLine("imports", facts({ way: "ai" }))).toBe("Deine eigene KI");
  });
  it("facts are read from the host", () => {
    const h = {
      ai: () => ({ preset: "openai", model: "m", ready: false, state: "foreign", needsKey: true, host: "" }),
      way: "none",
      folder: "X",
    };
    expect(changeFacts(h as never, 3)).toEqual({
      ai: { preset: "openai", model: "m", ready: false, keySaved: true },
      way: "none",
      folder: "X",
      total: 3,
    });
  });
});
