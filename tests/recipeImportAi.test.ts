// Translation and saving an idea use the AI chosen at the click, with its own address, key and picture settings (ADR 0022
// decisions 2 and 6); a chosen AI that is gone or not ready stops the action with a message and sends nothing.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiService, type AiHost } from "../src/aiService";
import { NO_FLAT_AI, profileFromFlat, type FlatAi } from "../src/aiProfiles";
import { DEFAULTS, type Settings } from "../src/settings";
import { makeNoteFormat } from "../src/noteFormat";
import { setLanguage } from "../src/i18n";
import type { Idea } from "../src/suggestAi";
import type { Recipe } from "../src/types";

const calls = vi.hoisted(() => ({ idea: vi.fn(), translate: vi.fn() }));
vi.mock("../src/aiImport", async (orig) => ({
  ...(await orig<typeof import("../src/aiImport")>()),
  saveIdeaWithAi: calls.idea,
  translateWithAi: calls.translate,
}));
import { saveIdea, translateRecipe } from "../src/recipeImport";

const GEMINI = "https://generativelanguage.googleapis.com";
const base: FlatAi = {
  ...NO_FLAT_AI,
  aiPreset: "gemini",
  aiProvider: "openai",
  aiEndpoint: `${GEMINI}/v1beta/openai`,
};
// `main` has declined pictures, `ab12cd34` (another model of the same provider) allows them.
const main = profileFromFlat({ ...base, aiModel: "flash", aiPictures: "off", aiPicturesFor: GEMINI }, "main");
const second = profileFromFlat(
  { ...base, aiModel: "pro", aiPictures: "on", aiImageModel: "img-x", aiPicturesFor: GEMINI },
  "ab12cd34",
);
const idea: Idea = { title: "Soup", description: "d", uses: [], missing: [] };
const recipe = { title: "R" } as unknown as Recipe;

function plugin(secrets: Record<string, string>, local: Record<string, string>) {
  const settings: Settings = { ...DEFAULTS, aiProfiles: [main, second], aiDefault: "main" };
  const store = new Map<string, unknown>(Object.entries(local));
  const keys = new Map(Object.entries(secrets));
  const host: AiHost = {
    app: {
      loadLocalStorage: (k: string) => store.get(k),
      saveLocalStorage: (k: string, v: unknown) => void store.set(k, v),
      secretStorage: {} as never,
    },
    settings,
    secret: (id) => keys.get(id) ?? null,
    save: () => Promise.resolve(),
    noteFormat: () => makeNoteFormat("de").format,
  };
  const order: string[] = [];
  const p = {
    aiService: new AiService(host),
    app: {},
    noteFormat: () => makeNoteFormat("de").format,
    extraProperties: () => [],
    writeFolder: () => {
      order.push("folder");
      return Promise.resolve("Recipes");
    },
  };
  return { p: p as never, order };
}
const both = () =>
  plugin(
    { "better-cooking-ai-key": "k1", "better-cooking-ai-key-ab12cd34": "k2" },
    { "better-cooking-ai-key-host": GEMINI, "better-cooking-ai-key-host-ab12cd34": GEMINI },
  );

beforeEach(() => {
  setLanguage("en");
  calls.idea.mockReset().mockResolvedValue({ status: "fehler", message: "stop" });
  calls.translate.mockReset().mockResolvedValue({ status: "fehler", message: "stop" });
});

describe("saving an idea with the chosen AI", () => {
  it("makes text and cover picture with the address, key and picture settings of that AI", async () => {
    await saveIdea(both().p, idea, "ab12cd34");
    const [, , ai, key, , , , pictures] = calls.idea.mock.calls[0] as unknown[];
    expect(ai).toMatchObject({ model: "pro" });
    expect(key).toBe("k2");
    expect(pictures).toMatchObject({ useAi: true, model: "img-x" });
  });

  it("uses the settings of the other AI for the other AI", async () => {
    await saveIdea(both().p, idea, "main");
    const [, , ai, key, , , , pictures] = calls.idea.mock.calls[0] as unknown[];
    expect(ai).toMatchObject({ model: "flash" });
    expect(key).toBe("k1");
    expect(pictures).toMatchObject({ useAi: false });
  });

  it("stops with a message and sends nothing for a chosen AI without a key here", async () => {
    const { p } = plugin({ "better-cooking-ai-key": "k1" }, { "better-cooking-ai-key-host": GEMINI });
    const r = await saveIdea(p, idea, "ab12cd34");
    expect(r.ok).toBe(false);
    expect(r.message).toContain("The chosen AI");
    expect(r.message).toContain("no longer ready");
    expect(calls.idea).not.toHaveBeenCalled();
  });

  it("stops for an AI that is gone, and does not fall back to another one", async () => {
    const r = await saveIdea(both().p, idea, "zzzzzzzz");
    expect(r.ok).toBe(false);
    expect(calls.idea).not.toHaveBeenCalled();
  });

  it("falls back to the usual AI only without an id", async () => {
    await saveIdea(both().p, idea, undefined);
    expect(calls.idea.mock.calls[0][3]).toBe("k1");
  });

  it("fixes the AI before anything is awaited", async () => {
    const { p, order } = both();
    const pending = saveIdea(p, idea, "ab12cd34");
    expect(order).toEqual(["folder"]);
    await pending;
  });
});

describe("translating with the chosen AI", () => {
  it("hands the id on: address and key of that AI", async () => {
    await translateRecipe(both().p, recipe, "German", "ab12cd34");
    const args = calls.translate.mock.calls[0];
    expect(args[2]).toMatchObject({ model: "pro" });
    expect(args[3]).toBe("k2");
  });

  it("stops with a message when the chosen AI is not ready or gone", async () => {
    const { p } = plugin({ "better-cooking-ai-key": "k1" }, { "better-cooking-ai-key-host": GEMINI });
    expect((await translateRecipe(p, recipe, "German", "ab12cd34")).ok).toBe(false);
    expect((await translateRecipe(p, recipe, "German", "zzzzzzzz")).ok).toBe(false);
    expect(calls.translate).not.toHaveBeenCalled();
  });
});
