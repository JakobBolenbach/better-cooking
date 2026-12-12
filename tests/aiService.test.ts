// The own AIs through the plugin's service (ADR 0022, plan step 2): which profile an action uses, the key of each profile
// in its own slot, bound to its own address, and the picture answer written to the profile that asked.
import { describe, expect, it, vi } from "vitest";
import * as aiImport from "../src/aiImport";
import { setLanguage } from "../src/i18n";
import { AiService, type AiHost } from "../src/aiService";
import { profileFromFlat, NO_FLAT_AI, type AiProfile, type FlatAi } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";

vi.mock("../src/aiImport", async (orig) => ({
  ...(await orig<typeof aiImport>()),
  suggestWithAi: vi.fn(async () => ({ ok: true as const, items: [], ideas: [] })),
}));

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
  const secrets = new Map<string, string>(Object.entries(o.secrets ?? {}));
  const lock = { on: false };
  const failSave = { on: false };
  const host: AiHost = {
    app: {
      loadLocalStorage: (k: string) => local.get(k),
      saveLocalStorage: (k: string, v: unknown) => void local.set(k, v),
      secretStorage: {
        setSecret: (id: string, v: string) => {
          if (lock.on) throw new Error("locked");
          if (v) secrets.set(id, v);
          else secrets.delete(id);
        },
        getSecret: (id: string) => secrets.get(id) ?? null,
        listSecrets: () => [...secrets.keys()],
      } as never,
    },
    get settings() {
      return settings;
    },
    secret: (id) => secrets.get(id) ?? null,
    save: (change) => {
      if (failSave.on) return Promise.reject(new Error("disk full"));
      saves.push(change);
      settings = { ...settings, ...change };
      return Promise.resolve();
    },
    noteFormat: () => makeNoteFormat("de").format,
  };
  return { ai: new AiService(host), local, saves, secrets, lock, failSave, settings: () => settings };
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
    expect(ai.ai(ai.useId()).provider).toBe("anthropic");
    expect(ai.aiKey(ai.useId())).toBe("k2");
  });

  it("uses the first ready one when the default has no key on this device", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      def: "ab12cd34",
      secrets: { "better-cooking-ai-key": "k1" },
      local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
    });
    expect(ai.useId()).toBe("main");
    expect(ai.aiKey(ai.useId())).toBe("k1");
    expect(ai.aiAvailable()).toBe(true);
  });

  it("has nothing ready and stays on the default without any key", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      def: "ab12cd34",
    });
    expect(ai.useId()).toBe("ab12cd34");
    expect(ai.aiAvailable()).toBe(false);
    expect(ai.aiKey(ai.useId())).toBeNull();
  });

  it("has no AI without profiles", () => {
    const { ai } = service([]);
    expect(ai.aiAvailable()).toBe(false);
    expect(ai.ai(ai.useId()).model).toBe("");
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
    expect(main.ai.aiKeyUse(undefined, undefined, "main").state).toBe("ok");
    expect(main.local.get("better-cooking-ai-key-host")).toBe(GEMINI_ORIGIN);
    const other = service([profileFromFlat(old, "ab12cd34")], { secrets: { "better-cooking-ai-key-ab12cd34": "k2" } });
    expect(other.ai.aiKeyUse(undefined, undefined, "ab12cd34").state).toBe("unconfirmed");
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
    expect(ai.pictures(ai.useId())).toMatchObject({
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
    await ai.answerPictures(true, undefined);
    expect(settings().aiProfiles?.[0]).toMatchObject({ pictures: "on", picturesFor: GEMINI_ORIGIN });
    expect(settings().aiPictures).toBe("on");
  });
});

describe("the list of AIs (plan step 3)", () => {
  const ready = {
    secrets: { "better-cooking-ai-key": "k1" },
    local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
  };

  it("adds an AI with nothing set up, chooses it for editing and keeps the default", async () => {
    const { ai, settings } = service([profileFromFlat(gemini, "main")], ready);
    const id = await ai.add();
    expect(settings().aiProfiles?.map((p) => p.id)).toEqual(["main", id]);
    expect(settings().aiDefault).toBe("main");
    expect(ai.editingId()).toBe(id);
    expect(ai.labels().get(id!)).toBe("New AI");
  });

  it("makes the first AI of an empty list main, as the fields and the guide do, and a later one a random id", async () => {
    const { ai, settings } = service([]);
    expect(await ai.add()).toBe("main");
    expect(settings().aiDefault).toBe("main");
    const second = await ai.add();
    expect(second).not.toBe("main");
    expect(ai.profiles().map((p) => p.id)).toEqual(["main", second]);
  });

  it("makes main again when main was removed and no AI has that id", async () => {
    const { ai } = service([profileFromFlat(anthropic, "ab12cd34")]);
    expect(await ai.add()).toBe("main");
  });

  it("names an AI that is not set up yet neutrally, and by its preset once it is", async () => {
    const { ai } = service([profileFromFlat(gemini, "main")], ready);
    const id = (await ai.add())!;
    expect(ai.labels().get(id)).toBe("New AI");
    await ai.saveFlat(id, { aiPreset: "anthropic", aiProvider: "anthropic", aiModel: "claude-x" });
    expect(ai.labels().get(id)).toBe("Anthropic");
  });

  it("goes back to the default AI when editing stops", async () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")]);
    ai.edit("ab12cd34");
    expect(ai.editingId()).toBe("ab12cd34");
    ai.stopEditing();
    expect(ai.editingId()).toBe("main");
    await ai.add();
    ai.stopEditing();
    expect(ai.editingId()).toBe("main");
  });

  it("adds at most five", async () => {
    const { ai, settings } = service([profileFromFlat(gemini, "main")]);
    for (let n = 0; n < 6; n++) await ai.add();
    expect(settings().aiProfiles).toHaveLength(5);
    expect(ai.canAdd()).toBe(false);
  });

  it("edits the chosen profile and leaves the others", async () => {
    const { ai, settings } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")]);
    ai.edit("ab12cd34");
    await ai.saveFlat(ai.editingId(), { aiModel: "claude-y" });
    expect(settings().aiProfiles?.map((p) => p.model)).toEqual(["gemini-flash", "claude-y"]);
    expect(settings().aiModel).toBe("gemini-flash");
  });

  it("removes an AI with its key and binding, and moves the default", async () => {
    const { ai, settings, secrets, local } = service(
      [profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")],
      {
        def: "ab12cd34",
        secrets: { "better-cooking-ai-key-ab12cd34": "k2", "better-cooking-ai-key": "k1" },
        local: { "better-cooking-ai-key-host-ab12cd34": "https://api.anthropic.com" },
      },
    );
    expect(await ai.remove("ab12cd34")).toBe(true);
    expect(settings().aiProfiles?.map((p) => p.id)).toEqual(["main"]);
    expect(settings().aiDefault).toBe("main");
    expect(secrets.has("better-cooking-ai-key-ab12cd34")).toBe(false);
    expect(secrets.get("better-cooking-ai-key")).toBe("k1");
    expect(local.get("better-cooking-ai-key-host-ab12cd34")).toBeNull();
  });

  it("removing main clears the mirror for older versions", async () => {
    const { ai, settings } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], ready);
    await ai.remove("main");
    expect(settings().aiModel).toBe("");
    expect(settings().aiDefault).toBe("ab12cd34");
  });

  it("copies a key only between AIs of the same origin", () => {
    const second = { ...profileFromFlat(gemini, "ab12cd34"), model: "gemini-pro" };
    const third = profileFromFlat(anthropic, "cd34ef56");
    const { ai, secrets } = service([profileFromFlat(gemini, "main"), second, third], ready);
    expect(ai.keySources("ab12cd34")).toEqual(["main"]);
    expect(ai.keySources("cd34ef56")).toEqual([]);
    expect(ai.copyKey("main", "cd34ef56")).toBe(false);
    expect(ai.copyKey("main", "ab12cd34")).toBe(true);
    expect(secrets.get("better-cooking-ai-key-ab12cd34")).toBe("k1");
    expect(ai.aiKey("ab12cd34")).toBe("k1");
  });

  it("duplicates an AI: same fields, a free name, the key in the own slot of the copy, the copy chosen for editing", async () => {
    const { ai, secrets, local, settings } = service([profileFromFlat(gemini, "main")], ready);
    const done = await ai.duplicate("main");
    expect(done).toMatchObject({ keyCopied: true, keyRefused: false });
    const copy = settings().aiProfiles!.find((x) => x.id === done.id)!;
    expect(copy).toMatchObject({
      preset: "gemini",
      endpoint: gemini.aiEndpoint,
      model: "gemini-flash",
      name: "Google Gemini 2",
    });
    expect(copy.id).not.toBe("main");
    expect(secrets.get(`better-cooking-ai-key-${copy.id}`)).toBe("k1");
    expect(local.get(`better-cooking-ai-key-host-${copy.id}`)).toBe(GEMINI_ORIGIN);
    // Two slots: the key of the first AI stays, and the source keeps its name.
    expect(secrets.get("better-cooking-ai-key")).toBe("k1");
    expect(settings().aiProfiles![0].name).toBe("Google Gemini");
    expect(ai.editingId()).toBe(copy.id);
    expect([...ai.labels().values()]).toEqual(["Google Gemini", "Google Gemini 2"]);
  });

  it("gives the copy the next free number, also when the source is a copy", async () => {
    const { ai, settings } = service([profileFromFlat(gemini, "main")], ready);
    const first = await ai.duplicate("main");
    const second = await ai.duplicate(first.id!);
    const names = settings().aiProfiles!.map((x) => x.name);
    expect(names).toEqual(["Google Gemini", "Google Gemini 2", "Google Gemini 3"]);
    expect(second.id).not.toBe(first.id);
  });

  it("duplicates an AI without a key and says so; adds none at the limit or for an unknown id", async () => {
    const { ai, settings } = service([profileFromFlat(gemini, "main")]);
    expect(await ai.duplicate("main")).toMatchObject({ keyCopied: false, keyRefused: false });
    expect(settings().aiProfiles).toHaveLength(2);
    expect((await ai.duplicate("nope0000")).id).toBeUndefined();
    const full = service(
      ["main", "aaaaaaa1", "aaaaaaa2", "aaaaaaa3", "aaaaaaa4"].map((id) => profileFromFlat(gemini, id)),
      ready,
    );
    expect((await full.ai.duplicate("main")).id).toBeUndefined();
    expect(full.settings().aiProfiles).toHaveLength(5);
  });

  it("adds no AI at all when the secret storage refuses the key", async () => {
    const t = service([profileFromFlat(gemini, "main")], ready);
    t.lock.on = true;
    expect(await t.ai.duplicate("main")).toEqual({ keyCopied: false, keyRefused: true });
    expect(t.settings().aiProfiles).toHaveLength(1);
    expect(t.saves).toEqual([]);
    expect([...t.local.keys()]).toEqual(["better-cooking-ai-key-host"]);
  });

  it("takes the key away again when the profile cannot be saved", async () => {
    const t = service([profileFromFlat(gemini, "main")], ready);
    t.failSave.on = true;
    await expect(t.ai.duplicate("main")).rejects.toThrow("disk full");
    expect([...t.secrets.keys()]).toEqual(["better-cooking-ai-key"]);
    expect([...t.local].filter(([, v]) => v)).toEqual([["better-cooking-ai-key-host", GEMINI_ORIGIN]]);
    expect(t.ai.editingId()).toBe("main");
  });

  it("copies the numbered name of a source and keeps the mirror of main for older versions", async () => {
    const named = { ...profileFromFlat(gemini, "main"), name: "Kitchen" };
    const { ai, settings } = service([named], ready);
    await ai.duplicate("main");
    expect(settings().aiProfiles!.map((x) => x.name)).toEqual(["Kitchen", "Kitchen 2"]);
    expect(settings().aiModel).toBe("gemini-flash");
  });

  it("tells equal names apart by the model", () => {
    const second = { ...profileFromFlat(gemini, "ab12cd34"), model: "gemini-pro" };
    const { ai } = service([profileFromFlat(gemini, "main"), second]);
    expect([...ai.labels().values()]).toEqual(["Google Gemini (gemini-flash)", "Google Gemini (gemini-pro)"]);
  });

  it("tells the key state per AI", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], ready);
    expect(ai.keyState("main")).toBe("ok");
    expect(ai.keyState("ab12cd34")).toBe("none");
  });
});

describe("review round 1 of #566", () => {
  it("gives address and key in one piece, of the same AI", () => {
    const { ai } = service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      def: "ab12cd34",
      secrets: { "better-cooking-ai-key": "k1" },
      local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
    });
    expect(ai.use(ai.useId())).toEqual({ id: "main", ai: ai.ai("main"), key: "k1" });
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
    await ai.answerPictures(false, undefined);
    expect(settings().aiProfiles?.find((p) => p.id === "ab12cd34")?.pictures).toBe("off");
    expect(settings().aiProfiles?.find((p) => p.id === "main")?.pictures).toBe("ask");
    expect(settings().aiPictures).toBe("ask");
  });
});

describe("the choice per action (ADR 0022 decision 2)", () => {
  const both = () =>
    service([profileFromFlat(gemini, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      secrets: { "better-cooking-ai-key": "k1", "better-cooking-ai-key-ab12cd34": "k2" },
      local: {
        "better-cooking-ai-key-host": GEMINI_ORIGIN,
        "better-cooking-ai-key-host-ab12cd34": "https://api.anthropic.com",
      },
    });

  it("offers the ready AIs with the default first and shows nothing for one", () => {
    expect(both().ai.choice("translate")).toMatchObject({ id: "main", show: "select" });
    expect(
      both()
        .ai.choice("translate")
        .options.map((o) => o.id),
    ).toEqual(["main", "ab12cd34"]);
    expect(
      service([profileFromFlat(gemini, "main")], { secrets: { "better-cooking-ai-key": "k1" } }).ai.choice("cook").show,
    ).toBe("none");
  });

  it("remembers the choice per kind on this device, never in data.json", () => {
    const { ai, local, saves } = both();
    ai.remember("cook", "ab12cd34");
    expect(ai.choice("cook").id).toBe("ab12cd34");
    expect(ai.choice("translate").id).toBe("main");
    expect(local.get("better-cooking-ai-choice")).toEqual({ cook: "ab12cd34" });
    expect(saves).toEqual([]);
  });

  it("does not remember an AI that is not set up", () => {
    const { ai, local } = both();
    ai.remember("cook", "zzzzzzzz");
    expect(local.has("better-cooking-ai-choice")).toBe(false);
  });

  it("falls back to the default when the remembered AI has no key any more, and when the stored value is bad", () => {
    const { ai, local, secrets } = both();
    ai.remember("cook", "ab12cd34");
    secrets.delete("better-cooking-ai-key-ab12cd34");
    expect(ai.choice("cook")).toMatchObject({ id: "main", show: "fixed" });
    local.set("better-cooking-ai-choice", { cook: 5, translate: "../x" });
    expect(ai.choice("translate").id).toBe("main");
  });

  it("takes a model that refuses pictures out of the receipt choice and names why", () => {
    const text = {
      ...NO_FLAT_AI,
      aiPreset: "groq",
      aiProvider: "openai" as const,
      aiEndpoint: "https://api.groq.com/openai/v1",
      aiModel: "llama-3.1-8b",
    };
    const { ai } = service([profileFromFlat(text, "main"), profileFromFlat(anthropic, "ab12cd34")], {
      secrets: { "better-cooking-ai-key": "k1", "better-cooking-ai-key-ab12cd34": "k2" },
      local: {
        "better-cooking-ai-key-host": "https://api.groq.com",
        "better-cooking-ai-key-host-ab12cd34": "https://api.anthropic.com",
      },
    });
    expect(ai.choice("translate").options).toHaveLength(2);
    expect(ai.choice("receipt")).toMatchObject({ id: "ab12cd34", show: "fixed", skipped: { reason: "noVision" } });
  });

  it("sends a request to the chosen AI with its own key, and to the usual one only when no choice was offered", () => {
    const { ai } = both();
    expect(ai.target("ab12cd34")).toMatchObject({ ok: true, u: { id: "ab12cd34", key: "k2" } });
    expect(ai.target(undefined)).toMatchObject({ ok: true, u: { id: "main", key: "k1" } });
  });

  it("refuses a chosen AI that is gone or not ready, with a message, and never takes another one", async () => {
    const { ai, secrets } = both();
    expect(ai.target("zzzzzzzz")).toMatchObject({ ok: false });
    secrets.delete("better-cooking-ai-key-ab12cd34");
    const t = ai.target("ab12cd34");
    expect(t).toMatchObject({ ok: false });
    expect(t.ok ? "" : t.message).toContain("Anthropic");
    expect(await ai.suggestRecipes("eggs", [], [], "ab12cd34")).toMatchObject({ ok: false });
    expect(await ai.suggestRecipes("eggs", [], [], "zzzzzzzz")).toMatchObject({ ok: false });
    expect(ai.pictureQuestion("ab12cd34")).toBeUndefined();
  });

  it("a synced address that left the key unbound makes the chosen AI not ready", () => {
    const { ai, local } = both();
    local.set("better-cooking-ai-key-host-ab12cd34", "https://other.example");
    expect(ai.target("ab12cd34")).toMatchObject({ ok: false });
  });

  it("asks and answers the cost of pictures for the chosen AI", async () => {
    const { ai, settings } = both();
    await ai.answerPictures(false, "ab12cd34");
    expect(settings().aiProfiles?.find((p) => p.id === "ab12cd34")?.pictures).toBe("off");
    expect(settings().aiProfiles?.find((p) => p.id === "main")?.pictures).toBe("ask");
    expect(ai.pictureQuestion("main")).toBeDefined();
    expect(ai.pictureQuestion("ab12cd34")).toBeUndefined();
  });
});

describe("What can I cook? asks in the language of the notes (#264, #593)", () => {
  it("hands on the language of the notes, not of the interface, with the text, the titles and the names taken away", async () => {
    setLanguage("en");
    try {
      const { ai } = service([profileFromFlat(gemini, "main")], {
        secrets: { "better-cooking-ai-key": "k1" },
        local: { "better-cooking-ai-key-host": GEMINI_ORIGIN },
      });
      await ai.suggestRecipes("Eier", ["Omelett"], ["Ei"], "main");
      expect(aiImport.suggestWithAi).toHaveBeenLastCalledWith(
        expect.objectContaining({ provider: "openai" }),
        "k1",
        "Eier",
        "de",
        ["Omelett"],
        ["Ei"],
      );
    } finally {
      setLanguage("de");
    }
  });
});
