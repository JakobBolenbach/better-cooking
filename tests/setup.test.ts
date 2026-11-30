import { describe, expect, it } from "vitest";
import {
  SETUP_VERSION,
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
  it("writes ai only when the AI can be used and is not chosen already", () => {
    expect(aiUseWay("auto", true)).toBe("ai");
    expect(aiUseWay("none", true)).toBe("ai");
    expect(aiUseWay("ai", true)).toBeNull();
    expect(aiUseWay("auto", false)).toBeNull();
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
  it("a step that is no longer part of the steps counts as the one before it", () => {
    expect(stepPosition("ai", "none").n).toBe(1);
  });
});

describe("aiPresetWrite", () => {
  const fresh = { aiPreset: "", aiProvider: DEFAULTS.aiProvider, aiEndpoint: "", aiModel: "" };
  it("fills a preset that differs from the current one", () => {
    expect(aiPresetWrite({ ...fresh, aiModel: "mine" }, "mistral")).toEqual(presetSettings(presetById("mistral")!));
  });
  it("fills the model of the current preset while none is set (a new install shows Anthropic without a model)", () => {
    expect(aiPresetWrite(fresh, "anthropic")).toEqual(presetSettings(presetById("anthropic")!));
  });
  it("keeps a model the user typed for the same provider", () => {
    expect(aiPresetWrite({ ...fresh, aiModel: "my-model" }, "anthropic")).toBeNull();
  });
  it("writes nothing for Other or an unknown id", () => {
    expect(aiPresetWrite(fresh, "other")).toBeNull();
    expect(aiPresetWrite(fresh, "nope")).toBeNull();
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
