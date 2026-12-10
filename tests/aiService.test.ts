// The own AIs through the plugin's service (ADR 0022, plan step 2): which profile an action uses, the key of each profile
// in its own slot, bound to its own address, and the picture answer written to the profile that asked.
import { describe, expect, it } from "vitest";
import { AiService, type AiHost } from "../src/aiService";
import { profileFromFlat, NO_FLAT_AI, type AiProfile, type FlatAi } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";

const gemini: FlatAi = {
  ...NO_FLAT_AI,
  aiPreset: "gemini",
  aiProvider: "openai",
  aiEndpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
  aiModel: "gemini-flash",
};
const anthropic: FlatAi = { ...NO_FLAT_AI, aiPreset: "anthropic", aiProvider: "anthropic", aiModel: "claude-x" };
const GEMINI_ORIGIN = "https://generativelanguage.googleapis.com";

function service(
  profiles: AiProfile[],
  o: { def?: string; secrets?: Record<string, string>; local?: Record<string, string> } = {},
) {
  let settings: Settings = { ...DEFAULTS, aiProfiles: profiles, aiDefault: o.def ?? profiles[0]?.id ?? "" };
  const local = new Map<string, unknown>(Object.entries(o.local ?? {}));
  const saves: Partial<Settings>[] = [];
  const host: AiHost = {
    app: {
      loadLocalStorage: (k: string) => local.get(k),
      saveLocalStorage: (k: string, v: unknown) => void local.set(k, v),
    },
    get settings() {
      return settings;
    },
    secret: (id) => o.secrets?.[id] ?? null,
    save: (change) => {
      saves.push(change);
      settings = { ...settings, ...change };
      return Promise.resolve();
    },
    noteFormat: () => makeNoteFormat("de").format,
  };
  return { ai: new AiService(host), local, saves, settings: () => settings };
}

describe("which AI an action uses", () => {
  it("uses the default when it is ready", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      def: "ab12cd34",
      secrets: { "better-cooking-ai-key": "k1", "better-cooking-ai-key-ab12cd34": "k2" },
      local: {
        "better-cooking-ai-key-host": GEMINI_ORIGIN,
        "better-cooking-ai-key-host-ab12cd34": "https://api.anthropic.com",
      },
    });
    expect(ai.useId()).toBe("ab12cd34");
    expect(ai.ai().provider).toBe("anthropic");
    expect(ai.aiKey()).toBe("k2");
  });

  it("uses the first ready one when the default has no key on this device", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      def: "ab12cd34",
      secrets: { "better-cooking-ai-key": "k1" },
      local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
    });
    expect(ai.useId()).toBe("main");
    expect(ai.aiKey()).toBe("k1");
    expect(ai.aiAvailable()).toBe(true);
  });

  it("has nothing ready and stays on the default without any key", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      def: "ab12cd34",
    });
    expect(ai.useId()).toBe("ab12cd34");
    expect(ai.aiAvailable()).toBe(false);
    expect(ai.aiKey()).toBeNull();
  });

  it("has no AI without profiles", () => {
    const { ai } = service([]);
    expect(ai.aiAvailable()).toBe(false);
    expect(ai.ai().model).toBe("");
  });
});

describe("the key of a profile", () => {
  it("is never sent to another profile's address", () => {
    // The Anthropic profile's key is bound to Anthropic; the Gemini profile has none of its own.
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      secrets: { "better-cooking-ai-key-ab12cd34": "k2" },
      local: { "better-cooking-ai-key-host-ab12cd34": "https://api.anthropic.com" },
    });
    expect(ai.aiKey("main")).toBeNull();
    expect(ai.aiKey("ab12cd34")).toBe("k2");
  });

  it("binds a key from before presets silently only for main", () => {
    const old = { ...gemini, aiPreset: "" };
    const main = service([profileFromFlat(old, "main")], { secrets: { "better-cooking-ai-key": "k1" } });
    expect(main.ai.aiKeyUse().state).toBe("ok");
    expect(main.local.get("better-cooking-ai-key-host")).toBe(GEMINI_ORIGIN);
    const other = service([profileFromFlat(old, "ab12cd34")], { secrets: { "better-cooking-ai-key-ab12cd34": "k2" } });
    expect(other.ai.aiKeyUse().state).toBe("unconfirmed");
    expect(other.local.size).toBe(0);
  });

  it("binds a saved key to the address of its own profile", () => {
    const { ai, local } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")]);
    ai.bindAiKey(true, "ab12cd34");
    expect(local.get("better-cooking-ai-key-host-ab12cd34")).toBe("https://api.anthropic.com");
    expect(local.has("better-cooking-ai-key-host")).toBe(false);
  });
});

describe("pictures", () => {
  it("reads the picture settings of the profile in use", () => {
    const main = { ...profileFromFlat(gemini, "main"), pictures: "on" as const, picturesFor: GEMINI_ORIGIN };
    const { ai } = service([main], {
      secrets: { "better-cooking-ai-key": "k1" },
      local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
    });
    expect(ai.pictures()).toMatchObject({
      aiPictures: "on",
      aiPicturesFor: GEMINI_ORIGIN,
      findPhotos: DEFAULTS.findPhotos,
    });
  });

  it("writes the answer to the profile that asked, and the mirror of main", async () => {
    const { ai, settings } = service([profileFromFlat(gemini, "main")], {
      secrets: { "better-cooking-ai-key": "k1" },
      local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
    });
    await ai.answerPictures(true);
    expect(settings().aiProfiles?.[0]).toMatchObject({ pictures: "on", picturesFor: GEMINI_ORIGIN });
    expect(settings().aiPictures).toBe("on");
  });
});

describe("review round 1 of #566", () => {
  it("gives address and key in one piece, of the same AI", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      def: "ab12cd34",
      secrets: { "better-cooking-ai-key": "k1" },
      local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
    });
    expect(ai.use()).toEqual({ id: "main", ai: ai.ai("main"), key: "k1" });
    expect(ai.use("ab12cd34")).toMatchObject({ id: "ab12cd34", key: null });
  });

  it("does not bind a key silently for the test of a candidate of another AI than main", async () => {
    const old = { ...gemini, aiPreset: "" };
    const { ai } = service([profileFromFlat(old, "ab12cd34")], { secrets: { "better-cooking-ai-key-ab12cd34": "k2" } });
    const r = await ai.testAi({ fields: old, key: "" }, "ab12cd34");
    expect(r.ok).toBe(false);
  });

  it("writes the picture answer to the AI in use and leaves main and the mirror", async () => {
    const { ai, settings } = service([profileFromFlat(anthropic, "main"), profileFromFlat(gemini, "ab12cd34")], {
      secrets: { "better-cooking-ai-key-ab12cd34": "k2" },
      local: { "better-cooking-ai-key-host-ab12cd34": GEMINI_ORIGIN },
    });
    await ai.answerPictures(false);
    expect(settings().aiProfiles?.find((p) => p.id === "ab12cd34")?.pictures).toBe("off");
    expect(settings().aiProfiles?.find((p) => p.id === "main")?.pictures).toBe("ask");
    expect(settings().aiPictures).toBe("ask");
  });
});
