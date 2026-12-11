// The AI key row of the plugin's settings store (ADR 0022 plan step 3): with the AI B chosen in the list, saving and removing
// the key change only the secret slot and the binding of B, and the key row shows whether B has a key.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { notices } from "./stubs/obsidianFake";
import { AI_KEY_ID } from "../src/ai";
import { AiService, type AiHost } from "../src/aiService";
import { NO_FLAT_AI, profileFromFlat } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";
import { setLanguage } from "../src/i18n";
import { pluginStore } from "../src/settingsStorePlugin";
import type BetterCookingPlugin from "../src/main";

const gemini = {
  ...NO_FLAT_AI,
  aiPreset: "gemini",
  aiProvider: "openai" as const,
  aiEndpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
  aiModel: "gemini-flash",
};
const anthropic = { ...NO_FLAT_AI, aiPreset: "anthropic", aiModel: "claude-x" };
const GEMINI_ORIGIN = "https://generativelanguage.googleapis.com";

function setup() {
  let settings: Settings = {
    ...DEFAULTS,
    aiProfiles: [profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")],
    aiDefault: "main",
  };
  const secrets = new Map([["better-cooking-ai-key", "k1"]]);
  const local = new Map<string, unknown>([["better-cooking-ai-key-host", GEMINI_ORIGIN]]);
  const secretStorage = {
    setSecret: (id: string, v: string) => void (v ? secrets.set(id, v) : secrets.delete(id)),
  };
  const save = (change: Partial<Settings>) => {
    settings = { ...settings, ...change };
    return Promise.resolve();
  };
  const host: AiHost = {
    app: {
      loadLocalStorage: (k: string) => local.get(k),
      saveLocalStorage: (k: string, v: unknown) => void local.set(k, v),
      secretStorage: secretStorage as never,
    },
    get settings() {
      return settings;
    },
    secret: (id) => secrets.get(id) ?? null,
    save,
    noteFormat: () => makeNoteFormat("en").format,
  };
  const aiService = new AiService(host);
  const plugin = {
    aiService,
    secret: (id: string) => secrets.get(id) ?? null,
    save,
    app: { secretStorage },
  } as unknown as BetterCookingPlugin;
  return { store: pluginStore(plugin), aiService, secrets, local };
}

beforeEach(() => {
  setLanguage("en");
  notices.length = 0;
});

describe("the AI key row with another AI chosen", () => {
  it("shows the key of the AI being edited", () => {
    const { store, aiService } = setup();
    expect(store.secretSaved(AI_KEY_ID)).toBe(true);
    aiService.edit("ab12cd34");
    expect(store.secretSaved(AI_KEY_ID)).toBe(false);
  });

  it("saves the key into the slot and the binding of that AI only", () => {
    const { store, aiService, secrets, local } = setup();
    aiService.edit("ab12cd34");
    expect(store.setSecret(AI_KEY_ID, "AI key", "k2")).toBe(true);
    expect(secrets.get("better-cooking-ai-key-ab12cd34")).toBe("k2");
    expect(local.get("better-cooking-ai-key-host-ab12cd34")).toBe("https://api.anthropic.com");
    expect(secrets.get("better-cooking-ai-key")).toBe("k1");
    expect(local.get("better-cooking-ai-key-host")).toBe(GEMINI_ORIGIN);
    expect(store.secretSaved(AI_KEY_ID)).toBe(true);
  });

  it("removes the key and the binding of that AI only", () => {
    const { store, aiService, secrets, local } = setup();
    aiService.edit("ab12cd34");
    store.setSecret(AI_KEY_ID, "AI key", "k2");
    expect(store.setSecret(AI_KEY_ID, "AI key", "")).toBe(true);
    expect(secrets.has("better-cooking-ai-key-ab12cd34")).toBe(false);
    expect(local.get("better-cooking-ai-key-host-ab12cd34")).toBeNull();
    expect(secrets.get("better-cooking-ai-key")).toBe("k1");
    expect(local.get("better-cooking-ai-key-host")).toBe(GEMINI_ORIGIN);
  });

  it("writes to main while the default is edited, and leaves a secret of another feature alone", () => {
    const { store, secrets } = setup();
    store.setSecret(AI_KEY_ID, "AI key", "k3");
    expect(secrets.get("better-cooking-ai-key")).toBe("k3");
    expect(store.setSecret("rezepte-claude-token", "Token", "t")).toBe(true);
    expect(secrets.get("rezepte-claude-token")).toBe("t");
    expect(secrets.get("better-cooking-ai-key-ab12cd34")).toBeUndefined();
  });
});
