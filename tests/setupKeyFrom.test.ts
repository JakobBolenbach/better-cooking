// "Use the key of …" in the key step of the guide (#571), on the real AI service with a fake secret storage: the key of
// another AI of the same address goes into the slot of the AI being edited, in the order of "Use this AI" (key, settings,
// binding), and a refusal leaves everything as it was.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { notices } from "./stubs/obsidianFake";
import { AiService } from "../src/aiService";
import { NO_FLAT_AI, profileFromFlat } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";
import { setLanguage } from "../src/i18n";
import { SetupService } from "../src/setupService";

const openai = {
  ...NO_FLAT_AI,
  aiPreset: "openai",
  aiProvider: "openai" as const,
  aiEndpoint: "https://api.openai.com/v1",
  aiModel: "mine",
};
const SLOT = "better-cooking-ai-key-ab12cd34";

function world(bind: string | undefined = "https://api.openai.com") {
  let settings: Settings = {
    ...DEFAULTS,
    aiProfiles: [profileFromFlat(openai, "main"), profileFromFlat(NO_FLAT_AI, "ab12cd34")],
    aiDefault: "main",
    processor: "none",
  };
  const secrets = new Map([["better-cooking-ai-key", "key-main"]]);
  const local = new Map<string, unknown>(bind ? [["better-cooking-ai-key-host", bind]] : []);
  const lock = { on: false };
  const app = {
    loadLocalStorage: (k: string) => local.get(k),
    saveLocalStorage: (k: string, v: unknown) => void local.set(k, v),
    secretStorage: {
      setSecret: (id: string, v: string) => {
        if (lock.on) throw new Error("locked");
        if (v) secrets.set(id, v);
        else secrets.delete(id);
      },
    },
  };
  const base = {
    app,
    get settings() {
      return settings;
    },
    secret: (id: string) => secrets.get(id) ?? null,
    save: (change: Partial<Settings>) => {
      settings = { ...settings, ...change };
      return Promise.resolve();
    },
    noteFormat: () => makeNoteFormat("en").format,
  };
  const aiService = new AiService(base as never);
  aiService.edit("ab12cd34");
  const plugin = { ...base, aiService, processorInfo: () => ({ ready: { claude: false, github: false, ai: true } }) };
  const host = new SetupService(plugin as never, false).host();
  return {
    host,
    aiService,
    secrets,
    local,
    lock,
    profile: () => settings.aiProfiles!.find((x) => x.id === "ab12cd34")!,
  };
}

beforeEach(() => {
  setLanguage("en");
  notices.length = 0;
});

describe("the key of another AI in the key step", () => {
  it("offers the AIs of the address the draft stands for, and none for another provider", () => {
    const w = world();
    expect(w.host.ai("openai").sources?.map((x) => x.id)).toEqual(["main"]);
    expect(w.host.ai("mistral").sources).toEqual([]);
  });

  it("takes the key into the slot of the edited AI, saves its settings, then binds it; the first AI keeps its own", async () => {
    const w = world();
    expect(await w.host.useAi({ preset: "openai", key: "", model: "mine", keyFrom: "main" }, { keepWay: true })).toBe(
      true,
    );
    expect(w.secrets.get(SLOT)).toBe("key-main");
    expect(w.profile()).toMatchObject({ preset: "openai", endpoint: "https://api.openai.com/v1", model: "mine" });
    expect(w.local.get("better-cooking-ai-key-host-ab12cd34")).toBe("https://api.openai.com");
    expect(w.secrets.get("better-cooking-ai-key")).toBe("key-main");
    expect(w.aiService.keyState("ab12cd34")).toBe("ok");
  });

  it("writes nothing when the secret storage refuses: the AI keeps its fields, there is no key and no binding", async () => {
    const w = world();
    w.lock.on = true;
    expect(await w.host.useAi({ preset: "openai", key: "", model: "mine", keyFrom: "main" }, { keepWay: true })).toBe(
      false,
    );
    expect(w.profile()).toMatchObject({ preset: "", endpoint: "", model: "" });
    expect(w.secrets.has(SLOT)).toBe(false);
    expect(w.local.has("better-cooking-ai-key-host-ab12cd34")).toBe(false);
  });

  it("writes nothing when the source does not fit the address of the draft", async () => {
    const w = world();
    expect(await w.host.useAi({ preset: "mistral", key: "", keyFrom: "main" }, { keepWay: true })).toBe(false);
    expect(w.profile()).toMatchObject({ preset: "", endpoint: "", model: "" });
    expect(w.secrets.has(SLOT)).toBe(false);
  });

  it("offers a key that is saved for another address (it is never sent there), but not an unconfirmed one", async () => {
    const w = world();
    await w.aiService.saveFlat("ab12cd34", {
      aiPreset: "openai",
      aiProvider: "openai",
      aiEndpoint: "https://api.openai.com/v1",
      aiModel: "m",
    });
    w.secrets.set(SLOT, "old");
    w.local.set("better-cooking-ai-key-host-ab12cd34", "https://api.mistral.ai");
    expect(w.host.ai().state).toBe("foreign");
    expect(w.host.ai().sources?.map((x) => x.id)).toEqual(["main"]);
    w.local.delete("better-cooking-ai-key-host-ab12cd34");
    expect(w.host.ai().state).toBe("unconfirmed");
  });
});
