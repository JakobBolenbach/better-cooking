import { describe, expect, it } from "vitest";
import {
  type AiFields,
  SETUP_VERSION,
  aiCandidate,
  aiPresetWrite,
  aiUseWay,
  importWay,
  newsMayShow,
  processorForWay,
  seenVersion,
  setupDue,
  stepPosition,
  stepsFor,
} from "../src/setup";
import { DEFAULTS } from "../src/settings";
import { migrateSettings } from "../src/migrate";
import { presetById, presetSettings } from "../src/aiPresets";
import type { Processor, Ready } from "../src/processor";
import { WhatsNewState } from "../src/whatsNewService";

const none: Ready = { claude: false, github: false, ai: false };
const ready = (o: Partial<Ready>): Ready => ({ ...none, ...o });

describe("setupDue", () => {
  it("is due when the field is missing, 0 or damaged", () => {
    expect(setupDue(undefined)).toBe(true);
    expect(setupDue(null)).toBe(true);
    expect(setupDue(0)).toBe(true);
    expect(setupDue("1")).toBe(true);
    expect(setupDue(Number.NaN)).toBe(true);
    expect(setupDue(-3)).toBe(true);
  });
  it("is due for an older version of the guide", () => {
    expect(setupDue(SETUP_VERSION - 1)).toBe(true);
  });
  it("is not due once the current version or a newer one was seen", () => {
    expect(setupDue(SETUP_VERSION)).toBe(false);
    expect(setupDue(SETUP_VERSION + 1)).toBe(false);
  });
  it("is due for a new install and for settings saved before the guide (no field in data.json)", () => {
    expect(DEFAULTS.setupSeen).toBe(0);
    const saved = { ...DEFAULTS, ...migrateSettings({ folder: "Recipes", processor: "none" }) };
    expect(setupDue(saved.setupSeen)).toBe(true);
    expect(setupDue({ ...DEFAULTS, ...migrateSettings({ setupSeen: SETUP_VERSION }) }.setupSeen)).toBe(false);
  });
  it("seenVersion reads only a positive number", () => {
    expect(seenVersion(2)).toBe(2);
    expect(seenVersion("2")).toBe(0);
    expect(seenVersion(Infinity)).toBe(0);
  });
});

describe("importWay: what the processor setting means for the three cards", () => {
  it("none, own AI, Claude and GitHub are what they say", () => {
    expect(importWay("none", ready({ claude: true }))).toBe("none");
    expect(importWay("ai", none)).toBe("ai");
    expect(importWay("claude", none)).toBe("processor");
    expect(importWay("github", ready({ ai: true }))).toBe("processor");
  });
  it("Automatic with nothing set up is without AI", () => {
    expect(importWay("auto", none)).toBe("none");
  });
  it("Automatic follows what is set up: Claude or GitHub first, then the own AI", () => {
    expect(importWay("auto", ready({ claude: true, ai: true }))).toBe("processor");
    expect(importWay("auto", ready({ github: true }))).toBe("processor");
    expect(importWay("auto", ready({ ai: true }))).toBe("ai");
  });
});

describe("processorForWay: nothing is broken by looking at the guide", () => {
  it("writes nothing for the way that is already the current one", () => {
    expect(processorForWay("none", "auto", none)).toBeNull();
    expect(processorForWay("none", "none", none)).toBeNull();
    expect(processorForWay("processor", "claude", ready({ claude: true }))).toBeNull();
  });
  it("writes none when the user chooses without AI over another way", () => {
    expect(processorForWay("none", "ai", none)).toBe("none");
    expect(processorForWay("none", "claude", ready({ claude: true }))).toBe("none");
    expect(processorForWay("none", "auto", ready({ github: true }))).toBe("none");
  });
  it("never writes for a processor (set up in the settings) and not for the own AI (written once it is ready)", () => {
    for (const current of ["auto", "none", "ai", "claude", "github"] as Processor[]) {
      expect(processorForWay("processor", current, none)).toBeNull();
      expect(processorForWay("ai", current, none)).toBeNull();
    }
  });
  it("Use this AI writes ai unless the way already means the own AI", () => {
    expect(aiUseWay("none", none)).toBe("ai");
    expect(aiUseWay("claude", ready({ claude: true, ai: true }))).toBe("ai");
    expect(aiUseWay("ai", ready({ ai: true }))).toBeNull();
    // "Automatic" with a ready AI already is the own AI: an existing user keeps "auto".
    expect(aiUseWay("auto", ready({ ai: true }))).toBeNull();
    // "Automatic" with Claude set up is not: Use this AI is a choice, the user gets what they chose.
    expect(aiUseWay("auto", ready({ claude: true, ai: true }))).toBe("ai");
  });
});

describe("steps", () => {
  it("has the AI step only for the own AI", () => {
    expect(stepsFor("none")).toEqual(["welcome", "recipes", "imports", "first"]);
    expect(stepsFor("processor")).toEqual(["welcome", "recipes", "imports", "first"]);
    expect(stepsFor("ai")).toEqual(["welcome", "recipes", "imports", "ai", "first"]);
  });
  it("counts and finds the neighbours", () => {
    expect(stepPosition("welcome", "none")).toEqual({ n: 1, of: 4, back: undefined, next: "recipes" });
    expect(stepPosition("imports", "ai")).toEqual({ n: 3, of: 5, back: "recipes", next: "ai" });
    expect(stepPosition("imports", "none").next).toBe("first");
    expect(stepPosition("first", "ai")).toEqual({ n: 5, of: 5, back: "ai", next: undefined });
    expect(stepPosition("first", "none").back).toBe("imports");
  });
  it("the closing page counts as the last step and goes back to the first recipe (#218)", () => {
    expect(stepPosition("done", "none")).toEqual({ n: 4, of: 4, back: "first", next: undefined });
    expect(stepPosition("done", "ai")).toMatchObject({ n: 5, of: 5 });
  });
  it("a step that is no longer part of the steps counts as the one before it", () => {
    expect(stepPosition("ai", "none").n).toBe(1);
  });
});

describe("the AI draft", () => {
  const fresh = { aiPreset: "", aiProvider: DEFAULTS.aiProvider, aiEndpoint: "", aiModel: "" };
  const openai = {
    aiPreset: "openai",
    aiProvider: "openai" as const,
    aiEndpoint: "https://api.openai.com/v1",
    aiModel: "mine",
  };
  const {
    aiPictures: _p,
    aiImageModel: _m,
    aiPicturesFor: _f,
    ...mistral
  } = presetSettings(presetById("mistral")!) as AiFields & Record<string, string>;

  it("another provider brings its address and suggested model, like the settings tab", () => {
    expect(aiCandidate(openai, { preset: "mistral" })).toEqual(mistral);
    expect(aiPresetWrite(openai, { preset: "mistral" })).toEqual({
      ...mistral,
      aiPictures: "ask",
      aiImageModel: "",
      aiPicturesFor: "",
    });
  });
  it("another provider starts the picture consent and image model over (#267: the price and the model were the old one's)", () => {
    const write = aiPresetWrite(openai, { preset: "gemini" });
    expect(write).toMatchObject({ aiPreset: "gemini", aiPictures: "ask", aiImageModel: "", aiPicturesFor: "" });
    expect(aiPresetWrite(openai, { preset: "openai", model: "other" })).not.toHaveProperty("aiPictures");
  });
  it("a typed model wins for every provider (#218: the guide fills the field with the suggestion)", () => {
    expect(aiCandidate(openai, { preset: "mistral", model: "typed" }).aiModel).toBe("typed");
    expect(aiCandidate(openai, { preset: "mistral", model: " " }).aiModel).toBe(mistral.aiModel);
    expect(aiPresetWrite(openai, { preset: "openai", model: "other" })).toEqual({ aiModel: "other" });
  });
  it("the same provider keeps its model, also one typed in the settings, and writes nothing", () => {
    expect(aiCandidate(openai, { preset: "openai" })).toEqual(openai);
    expect(aiPresetWrite(openai, { preset: "openai" })).toBeNull();
  });
  it("a new install shows Anthropic without a model: the suggestion is filled in", () => {
    const write = aiPresetWrite(fresh, { preset: "anthropic" });
    expect(write).toEqual({ aiModel: presetById("anthropic")!.model });
  });
  it("a provider without a suggestion (LM Studio) takes the typed model; same provider and no typed model keeps its own", () => {
    expect(aiCandidate(openai, { preset: "lmstudio", model: "local" })).toMatchObject({
      aiPreset: "lmstudio",
      aiModel: "local",
    });
    expect(aiCandidate(openai, { preset: "lmstudio" }).aiModel).toBe("");
    const lm = { ...(presetSettings(presetById("lmstudio")!) as AiFields), aiModel: "loaded" };
    expect(aiCandidate(lm, { preset: "lmstudio", model: "" }).aiModel).toBe("loaded");
    expect(aiPresetWrite(lm, { preset: "lmstudio", model: "loaded" })).toBeNull();
    expect(aiPresetWrite(lm, { preset: "lmstudio", model: "other" })).toEqual({ aiModel: "other" });
  });
  it("Other and unknown ids change nothing", () => {
    expect(aiCandidate(openai, { preset: "other" })).toEqual(openai);
    expect(aiPresetWrite(openai, { preset: "nope" })).toBeNull();
  });
});

describe("what is new waits for the guide", () => {
  const releases = [{ version: "1.1.0", en: ["a"], de: ["a"] }];
  const state = (stored: string) => {
    const box = { value: stored as unknown };
    return {
      box,
      news: new WhatsNewState({
        store: { load: () => box.value, save: (v) => (box.value = v) },
        current: "1.1.0",
        newInstall: false,
        enabled: true,
        releases,
      }),
    };
  };
  it("the rule: only when the setting allows it and the guide is not due", () => {
    expect(newsMayShow(true, false)).toBe(true);
    expect(newsMayShow(true, true)).toBe(false);
    expect(newsMayShow(false, false)).toBe(false);
  });
  it("shows no hint while the guide is due, and the hint comes after the guide, still not marked as seen", () => {
    const { news, box } = state("1.0.0");
    expect(news.host(newsMayShow(true, true), () => undefined).pending).toEqual([]);
    expect(box.value).toBe("1.0.0");
    expect(news.host(newsMayShow(true, false), () => undefined).pending).toHaveLength(1);
    expect(box.value).toBe("1.0.0");
  });
});
