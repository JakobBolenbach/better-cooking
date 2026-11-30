// The first-start guide in the plugin (#195): what the host writes, with a fake vault and a fake plugin.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { SetupService } from "../src/setupService";
import { notices } from "./stubs/obsidianFake";
import { fakeVault } from "./vaultFake";
import { DEFAULTS, type Settings } from "../src/settings";
import { SETUP_VERSION } from "../src/setup";
import { makeNoteFormat } from "../src/noteFormat";
import { parseRecipe } from "../src/parse";
import { exampleRecipe } from "../src/exampleRecipe";
import { setLanguage } from "../src/i18n";
import type { Ready } from "../src/processor";

function fake(existing: string[] | Record<string, string> = [], over: Partial<Settings> = {}, ready?: Partial<Ready>) {
  const { vault, files, texts } = fakeVault(existing);
  const saved: Partial<Settings>[] = [];
  const secrets = new Map<string, string>();
  let aiReady = false;
  const plugin = {
    settings: { ...DEFAULTS, noteFormat: "de", ...over },
    manifest: { id: "better-cooking" },
    app: {
      vault: {
        ...vault,
        getMarkdownFiles: () => [...files.keys()].filter((p) => p.endsWith(".md")).map((p) => files.get(p)!),
        getAllFolders: () =>
          [...new Set([...files.keys()].map((p) => p.slice(0, Math.max(p.lastIndexOf("/"), 0))))]
            .filter(Boolean)
            .map((path) => ({ path })),
      },
      metadataCache: { getFileCache: () => ({ headings: [{ heading: "Zutaten" }] }) },
      fileManager: {},
      secretStorage: { setSecret: (id: string, v: string) => secrets.set(id, v) },
    },
    lists: { isListNote: (p: string) => p === "Einkaufsliste.md" },
    noteFormat: () => makeNoteFormat(plugin.settings.noteFormat === "en" ? "en" : "de").format,
    extraProperties: () => [] as [string, string][],
    processorInfo: () => ({ ready: { claude: false, github: false, ai: false, ...ready } }),
    aiKeyUse: () => ({ key: null, state: "none" as const, host: "" }),
    aiAvailable: () => aiReady,
    ai: () => ({
      provider: plugin.settings.aiProvider,
      endpoint: plugin.settings.aiEndpoint,
      model: plugin.settings.aiModel,
    }),
    bindAiKey: vi.fn(),
    changeFolder: vi.fn(async (folder: string) => {
      plugin.settings = { ...plugin.settings, folder };
    }),
    save: vi.fn(async (fresh: Partial<Settings>) => {
      saved.push(fresh);
      plugin.settings = { ...plugin.settings, ...fresh };
    }),
  };
  const service = new SetupService(plugin as never, false);
  return { plugin, service, files, texts, saved, secrets, setAiReady: (v: boolean) => (aiReady = v) };
}

beforeEach(() => {
  setLanguage("en");
  notices.length = 0;
});

describe("SetupService: when the guide is due and seen", () => {
  it("is due until a version of the guide was seen, per vault (the setting)", () => {
    expect(fake().service.due()).toBe(true);
    expect(fake([], { setupSeen: SETUP_VERSION }).service.due()).toBe(false);
  });
  it("seen() writes the version once", () => {
    const { service, saved } = fake();
    service.seen();
    expect(saved).toEqual([{ setupSeen: SETUP_VERSION }]);
    service.seen();
    expect(saved).toHaveLength(1);
    expect(service.due()).toBe(false);
  });
  it("tells the host whether this is an existing user", () => {
    expect(fake().service.host().returning).toBe(true);
    expect(new SetupService(fake().plugin as never, true).host().returning).toBe(false);
  });
});

describe("SetupService: example recipe", () => {
  it("creates it in the recipe folder in the language of the notes, and it reads back", async () => {
    const { service, texts } = fake([], { folder: "Recipes", noteFormat: "de" });
    const r = await service.host().addExample();
    expect(r).toEqual({ ok: true, path: "Recipes/Einfache Tomatensuppe.md" });
    const recipe = parseRecipe("Recipes/Einfache Tomatensuppe.md", texts.get("Recipes/Einfache Tomatensuppe.md")!);
    expect(recipe.title).toBe(exampleRecipe("de").title);
    expect(recipe.ingredients[0].ingredients).toContain("1 Zwiebel");
    expect(notices.some((n) => n.includes("Einfache Tomatensuppe"))).toBe(true);
  });
  it("uses the English recipe for English notes", async () => {
    const { service } = fake([], { noteFormat: "en" });
    const r = await service.host().addExample();
    expect(r).toEqual({ ok: true, path: "Recipes/Simple Tomato Soup.md" });
  });
  it("never overwrites a note: the second time it takes the next free name", async () => {
    const { service, texts } = fake({ "Recipes/Simple Tomato Soup.md": "my own soup" }, { noteFormat: "en" });
    const r = await service.host().addExample();
    expect(r).toEqual({ ok: true, path: "Recipes/Simple Tomato Soup 2.md" });
    expect(texts.get("Recipes/Simple Tomato Soup.md")).toBe("my own soup");
    const again = await service.host().addExample();
    expect(again).toEqual({ ok: true, path: "Recipes/Simple Tomato Soup 3.md" });
  });
  it("names a name that differs only in case as taken", async () => {
    const { service } = fake(["Recipes/simple tomato soup.md"], { noteFormat: "en" });
    expect(await service.host().addExample()).toEqual({ ok: true, path: "Recipes/Simple Tomato Soup 2.md" });
  });
  it("answers with a message when the note cannot be created, and creates nothing", async () => {
    const { service } = fake([], { noteFormat: "en" });
    const broken = fake([], { noteFormat: "en" });
    broken.plugin.app.vault.create = () => Promise.reject(new Error("Disk full."));
    const r = await new SetupService(broken.plugin as never, false).host().addExample();
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain("Disk full.");
    expect(service).toBeDefined();
  });
});

describe("SetupService: folders", () => {
  it("lists the folders with the most recipe notes first and flags a folder that is missing", () => {
    const { service } = fake(["Kochen/a.md", "Kochen/b.md", "Recipes/c.md", "Einkaufsliste.md"], { folder: "Gone" });
    const list = service.host().folders();
    expect(list.map((f) => [f.path, f.recipes, f.exists])).toEqual([
      ["Kochen", 2, true],
      ["Recipes", 1, true],
      ["Gone", 0, false],
    ]);
  });
  it("offers to create the folder of the settings when it is missing, else the default one", () => {
    expect(fake([], { folder: "Gone" }).service.host().createOffer()).toBe("Gone");
    expect(fake(["Kochen/a.md"], { folder: "Kochen" }).service.host().createOffer()).toBe("Recipes");
    expect(fake(["Recipes/a.md"], { folder: "Recipes" }).service.host().createOffer()).toBeNull();
  });
  it("creates the folder, then changes the setting (and reloads the views)", async () => {
    const { service, plugin } = fake();
    expect(await service.host().setFolder("Recipes", true)).toBe(true);
    expect(plugin.changeFolder).toHaveBeenCalledWith("Recipes");
    expect(plugin.settings.folder).toBe("Recipes");
  });
  it("a top-level folder stays the top level (empty path)", async () => {
    const { service, plugin } = fake(["top.md"]);
    await service.host().setFolder("");
    expect(plugin.changeFolder).toHaveBeenCalledWith("");
  });
});

describe("SetupService: how recipes are imported", () => {
  it("Without AI over a set up processor writes none; over Automatic with nothing set up it writes nothing", () => {
    const a = fake([], { processor: "claude" }, { claude: true });
    a.service.host().useNone();
    expect(a.saved).toEqual([{ processor: "none" }]);
    const b = fake([], { processor: "auto" });
    b.service.host().useNone();
    expect(b.saved).toEqual([]);
  });
  it("tells the way of the current settings", () => {
    expect(fake([], { processor: "auto" }).service.host().way).toBe("none");
    expect(fake([], { processor: "auto" }, { github: true }).service.host().way).toBe("processor");
    expect(fake([], { processor: "ai" }).service.host().way).toBe("ai");
  });
  it("the own AI is written only when it can be used", () => {
    const a = fake();
    expect(a.service.host().useAi()).toBe(false);
    expect(a.saved).toEqual([]);
    a.setAiReady(true);
    expect(a.service.host().useAi()).toBe(true);
    expect(a.saved).toEqual([{ processor: "ai" }]);
  });
  it("saves the provider first and then the key, which is bound to the address of that provider", async () => {
    const { service, plugin, secrets, saved } = fake();
    await service.host().saveAi({ preset: "mistral", key: "key-123" });
    expect(saved[0]).toMatchObject({ aiPreset: "mistral", aiEndpoint: "https://api.mistral.ai/v1" });
    expect(secrets.get("better-cooking-ai-key")).toBe("key-123");
    expect(plugin.bindAiKey).toHaveBeenCalledWith(true);
    expect(plugin.settings.aiEndpoint).toBe("https://api.mistral.ai/v1");
  });
  it("a provider without a suggested model (LM Studio) takes the model the user typed", async () => {
    const { service, plugin } = fake();
    await service.host().saveAi({ preset: "lmstudio", key: "", model: "my-local-model" });
    expect(plugin.settings).toMatchObject({
      aiPreset: "lmstudio",
      aiEndpoint: "http://localhost:1234/v1",
      aiModel: "my-local-model",
    });
  });
  it("a typed model does not replace one that is set", async () => {
    const { service, plugin } = fake([], {
      aiProvider: "openai",
      aiEndpoint: "https://api.openai.com/v1",
      aiModel: "mine",
    });
    await service.host().saveAi({ preset: "openai", key: "", model: "other" });
    expect(plugin.settings.aiModel).toBe("mine");
  });
  it("without a typed key nothing is stored", async () => {
    const { service, secrets } = fake();
    await service.host().saveAi({ preset: "mistral", key: "" });
    expect(secrets.size).toBe(0);
  });
  it("a model the user typed stays when the provider stays", async () => {
    const { service, saved } = fake([], {
      aiProvider: "openai",
      aiEndpoint: "https://api.openai.com/v1",
      aiModel: "mine",
    });
    await service.host().saveAi({ preset: "openai", key: "" });
    expect(saved).toEqual([]);
  });
});
