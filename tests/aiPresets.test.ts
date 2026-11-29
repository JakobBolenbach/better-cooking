import { describe, expect, it } from "vitest";
import {
  AI_PRESETS,
  OTHER_PRESET,
  currentPreset,
  detectPreset,
  presetAddresses,
  presetSettings,
  presetById,
} from "../src/aiPresets";
import { endpointValid } from "../src/ai";
import { migrateSettings } from "../src/migrate";
import { DEFAULTS } from "../src/settings";

describe("presets (#197)", () => {
  it("have unique ids, valid addresses and a model unless the server decides", () => {
    expect(new Set(AI_PRESETS.map((p) => p.id)).size).toBe(AI_PRESETS.length);
    for (const p of AI_PRESETS.filter((x) => x.id !== OTHER_PRESET)) {
      expect(endpointValid(p.endpoint) && !!p.endpoint).toBe(true);
      if (p.id !== "lmstudio") expect(p.model).not.toBe("");
      if (p.url) expect(p.url.startsWith("https://")).toBe(true);
    }
  });

  it("need no key exactly for the local servers", () => {
    expect(AI_PRESETS.filter((p) => !p.needsKey).map((p) => p.id)).toEqual(["ollama", "lmstudio", "other"]);
    expect(presetById("ollama")?.endpoint).toBe("http://localhost:11434/v1");
    expect(presetById("lmstudio")?.endpoint).toBe("http://localhost:1234/v1");
  });

  it("list every address they can reach", () => {
    expect(presetAddresses()).toContain("https://generativelanguage.googleapis.com/v1beta/openai");
    expect(presetAddresses()).toHaveLength(AI_PRESETS.length - 1);
  });

  it("fill only the existing settings and the choice; other keeps the user's values", () => {
    expect(presetSettings(presetById("mistral")!)).toEqual({
      aiPreset: "mistral",
      aiProvider: "openai",
      aiEndpoint: "https://api.mistral.ai/v1",
      aiModel: "mistral-small-latest",
    });
    expect(presetSettings(presetById("other")!)).toEqual({ aiPreset: "other" });
  });
});

describe("recognising existing settings (#197)", () => {
  it("finds a preset from provider and address, ignoring a trailing slash and case", () => {
    expect(detectPreset("openai", "").id).toBe("openai");
    expect(detectPreset("anthropic", "").id).toBe("anthropic");
    expect(detectPreset("anthropic", "https://api.anthropic.com/").id).toBe("anthropic");
    expect(detectPreset("openai", "http://localhost:11434/v1/").id).toBe("ollama");
    expect(detectPreset("openai", "HTTPS://API.GROQ.COM/openai/v1").id).toBe("groq");
  });

  it("falls back to other for an unknown address or an Anthropic proxy", () => {
    expect(detectPreset("openai", "http://nas.local:8080/v1").id).toBe("other");
    expect(detectPreset("anthropic", "https://proxy.example/").id).toBe("other");
  });

  it("prefers the chosen preset if it fits the interface type, else recognises", () => {
    const base = { aiProvider: "openai" as const, aiEndpoint: "http://localhost:11434/v1" };
    expect(currentPreset({ ...base, aiPreset: "other" }).id).toBe("other");
    expect(currentPreset({ ...base, aiPreset: "" }).id).toBe("ollama");
    expect(currentPreset({ ...base, aiPreset: "gone" }).id).toBe("ollama");
    expect(currentPreset({ ...base, aiPreset: "anthropic" }).id).toBe("ollama");
  });

  it("needs no migration: old settings have no aiPreset, a damaged value is dropped", () => {
    expect(DEFAULTS.aiPreset).toBe("");
    expect(migrateSettings({ aiProvider: "openai", aiEndpoint: "http://localhost:1234/v1" })).not.toHaveProperty(
      "aiPreset",
    );
    expect(migrateSettings({ aiPreset: 5 })).not.toHaveProperty("aiPreset");
    expect(migrateSettings({ aiPreset: "groq" }).aiPreset).toBe("groq");
  });
});
