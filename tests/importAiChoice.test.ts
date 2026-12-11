// The own AI of the import actions is the one the user chose at the click (ADR 0022 decisions 2 and 6): the import of a text
// or a page, the social media import, "Fetch again" and the feedback use that AI's address and key, fix it before anything
// is awaited, and stop with a message (sending nothing) for a chosen AI that is gone or not ready.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));
vi.mock("../src/notice", () => import("./stubs/obsidianFake"));
const calls = vi.hoisted(() => ({ importAi: vi.fn(), recipeAi: vi.fn(), social: vi.fn() }));
vi.mock("../src/aiImport", async (orig) => ({
  ...(await orig<typeof import("../src/aiImport")>()),
  importWithAi: calls.importAi,
  recipeWithAi: calls.recipeAi,
}));
vi.mock("../src/socialImport", () => ({ importSocial: calls.social }));
const page = vi.hoisted(() => ({ html: "" }));
vi.mock("../src/localImport", async (orig) => ({
  ...(await orig<typeof import("../src/localImport")>()),
  loadPage: vi.fn(async () => ({ html: page.html })),
}));
import { AiService, type AiHost } from "../src/aiService";
import { NO_FLAT_AI, profileFromFlat, type FlatAi } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";
import { setLanguage } from "../src/i18n";
import { importRecipe } from "../src/recipeImport";
import { Refetcher } from "../src/refetchService";
import { recipeNote } from "../src/recipeNote";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { NOTE, first, setup } from "./improveFake";

const GEMINI = "https://generativelanguage.googleapis.com";
const base: FlatAi = {
  ...NO_FLAT_AI,
  aiPreset: "gemini",
  aiProvider: "openai",
  aiEndpoint: `${GEMINI}/v1beta/openai`,
};
const main = profileFromFlat({ ...base, aiModel: "flash" }, "main");
const second = profileFromFlat({ ...base, aiModel: "pro" }, "ab12cd34");
const TEXT = "Spaghetti mit Tomaten\n200 g Spaghetti\n400 g Tomaten\nKochen und mischen.";
const REEL = "https://www.instagram.com/reel/abc123/";

/** An AiService over the two AIs; `keys` are the secrets, bound to the Gemini address. */
function aiService(keys: Record<string, string>, onSecret?: () => void) {
  const settings: Settings = { ...DEFAULTS, aiProfiles: [main, second], aiDefault: "main" };
  const local = new Map<string, unknown>([
    ["better-cooking-ai-key-host", GEMINI],
    ["better-cooking-ai-key-host-ab12cd34", GEMINI],
  ]);
  const host: AiHost = {
    app: {
      loadLocalStorage: (k: string) => local.get(k),
      saveLocalStorage: (k: string, v: unknown) => void local.set(k, v),
      secretStorage: {} as never,
    },
    settings,
    secret: (id) => (onSecret?.(), keys[id] ?? null),
    save: () => Promise.resolve(),
    noteFormat: () => makeNoteFormat("de").format,
  };
  return new AiService(host);
}
const both = { "better-cooking-ai-key": "k1", "better-cooking-ai-key-ab12cd34": "k2" };

function plugin(keys: Record<string, string>, route: unknown = null) {
  const svc = aiService(keys);
  const order: string[] = [];
  const p = {
    aiService: svc,
    app: {},
    settings: { ...DEFAULTS, readWebsitesLocally: true },
    noteFormat: () => makeNoteFormat("de").format,
    extraProperties: () => [],
    rememberCover: vi.fn(),
    processorInfo: () => ({
      active: "ai",
      ready: { claude: false, github: false, ai: true },
      status: { short: "", long: "" },
      route: () => route,
    }),
    writeFolder: () => {
      order.push("folder");
      return Promise.resolve("Recipes");
    },
  };
  return { p: p as never, order, keys };
}

beforeEach(() => {
  setLanguage("en");
  calls.importAi.mockReset().mockResolvedValue({ status: "fehler", message: "stop" });
  calls.recipeAi.mockReset().mockResolvedValue({ error: "stop" });
  calls.social.mockReset().mockResolvedValue({ ok: false, why: "none", message: "stop" });
});

describe("the import of a text with the chosen AI", () => {
  it("reads with the address and the key of that AI", async () => {
    await importRecipe(plugin(both).p, TEXT, [], "ab12cd34");
    const [, , ai, key] = calls.importAi.mock.calls[0] as unknown[];
    expect(ai).toMatchObject({ model: "pro" });
    expect(key).toBe("k2");
  });

  it("takes the AI the usual rule gives without an id", async () => {
    await importRecipe(plugin(both).p, TEXT, [], undefined);
    expect(calls.importAi.mock.calls[0][3]).toBe("k1");
  });

  it("fixes the AI before anything is awaited: a key removed meanwhile changes nothing", async () => {
    const k = { ...both } as Record<string, string>;
    const { p } = plugin(k);
    const running = importRecipe(p, TEXT, [], "ab12cd34");
    delete k["better-cooking-ai-key-ab12cd34"];
    await running;
    expect(calls.importAi.mock.calls[0][3]).toBe("k2");
  });

  it("stops with a message and sends nothing for a chosen AI that is not ready or gone", async () => {
    const { p } = plugin({ "better-cooking-ai-key": "k1" });
    for (const id of ["ab12cd34", "zzzzzzzz"]) {
      const r = await importRecipe(p, TEXT, [], id);
      expect(r.ok).toBe(false);
      expect(r.message).toContain("chosen AI");
    }
    expect(calls.importAi).not.toHaveBeenCalled();
  });
});

describe("the social media import with the chosen AI", () => {
  const route = { via: "local", ai: true, fallback: null };

  it("reads the post with that AI", async () => {
    await importRecipe(plugin(both, route).p, REEL, [], "ab12cd34");
    const c = calls.social.mock.calls[0][0] as { ai: { settings: { model: string }; key: string } };
    expect(c.ai.settings.model).toBe("pro");
    expect(c.ai.key).toBe("k2");
  });

  it("hands on the message for a chosen AI that is gone, to be given only where the AI is needed", async () => {
    await importRecipe(plugin({ "better-cooking-ai-key": "k1" }, route).p, REEL, [], "ab12cd34");
    const c = calls.social.mock.calls[0][0] as { ai: { error: string } };
    expect(c.ai.error).toContain("chosen AI");
  });

  it("does not ask for an AI where the route reads without one", async () => {
    await importRecipe(
      plugin({ "better-cooking-ai-key": "k1" }, { via: "local", ai: false, fallback: null }).p,
      REEL,
      [],
      "ab12cd34",
    );
    expect((calls.social.mock.calls[0][0] as { ai?: unknown }).ai).toBeUndefined();
  });
});

describe("Fetch again with the chosen AI", () => {
  const note = () =>
    recipeNote(first, { today: "2026-11-01", format: DEFAULT_FORMAT, source: "https://example.org/r", via: "rules" });
  const withAi = (keys: Record<string, string>) => {
    const s = setup({ [NOTE]: note() }, []);
    (s.plugin as unknown as { aiService: unknown }).aiService = Object.assign(aiService(keys), {});
    return s;
  };
  beforeEach(() => {
    page.html = "<html><body>no recipe data</body></html>";
    calls.recipeAi.mockResolvedValue({ recipe: first });
  });

  it("reads the page with that AI, only on the click with the AI", async () => {
    const s = withAi(both);
    const refetcher = new Refetcher(s.plugin as never);
    await refetcher.preview(NOTE, false, "ab12cd34");
    expect(calls.recipeAi).not.toHaveBeenCalled();
    await refetcher.preview(NOTE, true, "ab12cd34");
    const [ai, key] = calls.recipeAi.mock.calls[0] as unknown[];
    expect(ai).toMatchObject({ model: "pro" });
    expect(key).toBe("k2");
  });

  it("fixes the AI before anything is awaited: a key removed meanwhile changes nothing", async () => {
    const keys = { ...both } as Record<string, string>;
    const running = new Refetcher(withAi(keys).plugin as never).preview(NOTE, true, "ab12cd34");
    delete keys["better-cooking-ai-key-ab12cd34"];
    await running;
    expect(calls.recipeAi.mock.calls[0][1]).toBe("k2");
  });

  it("stops with a message for a chosen AI that is gone", async () => {
    const s = withAi({ "better-cooking-ai-key": "k1" });
    const r = await new Refetcher(s.plugin as never).preview(NOTE, true, "ab12cd34");
    expect(r).toMatchObject({ ok: false });
    expect((r as { message: string }).message).toContain("chosen AI");
    expect(calls.recipeAi).not.toHaveBeenCalled();
  });
});

describe("feedback with the chosen AI", () => {
  const note = () =>
    recipeNote(first, { today: "2026-11-01", format: DEFAULT_FORMAT, source: "https://example.org/r", via: "rules" });
  const withAi = (keys: Record<string, string>) => {
    const s = setup({ [NOTE]: note() }, []);
    Object.assign(s.plugin, {
      aiService: aiService(keys),
      processorInfo: () => ({ ready: { claude: false, github: false, ai: true } }),
    });
    return s;
  };
  beforeEach(() => {
    page.html = "<html><body>x</body></html>";
    calls.recipeAi.mockResolvedValue({ recipe: first });
  });

  it("reads with that AI", async () => {
    const r = new Refetcher(withAi(both).plugin as never);
    await r.previewFeedback(NOTE, "The salt is missing", "ab12cd34");
    const [ai, key] = calls.recipeAi.mock.calls[0] as unknown[];
    expect(ai).toMatchObject({ model: "pro" });
    expect(key).toBe("k2");
  });

  it("fixes the AI before anything is awaited: a key removed meanwhile changes nothing", async () => {
    const keys = { ...both } as Record<string, string>;
    const running = new Refetcher(withAi(keys).plugin as never).previewFeedback(
      NOTE,
      "The salt is missing",
      "ab12cd34",
    );
    delete keys["better-cooking-ai-key-ab12cd34"];
    await running;
    expect(calls.recipeAi.mock.calls[0][1]).toBe("k2");
  });

  it("stops with a message for a chosen AI that is gone, and sends nothing", async () => {
    const r = new Refetcher(withAi({ "better-cooking-ai-key": "k1" }).plugin as never);
    const out = await r.previewFeedback(NOTE, "The salt is missing", "ab12cd34");
    expect(out).toMatchObject({ ok: false });
    expect((out as { message: string }).message).toContain("chosen AI");
    expect(calls.recipeAi).not.toHaveBeenCalled();
  });
});
