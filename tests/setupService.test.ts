// The first-start guide in the plugin (#195): what the host writes, with a fake vault and a fake plugin (tests/setupPluginFake.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => import("./stubs/obsidianFake"));

import { notices } from "./stubs/obsidianFake";
import { fakePlugin } from "./setupPluginFake";
import { SETUP_VERSION } from "../src/setup";
import { parseRecipe } from "../src/parse";
import { exampleRecipe } from "../src/exampleRecipe";
import { SetupService } from "../src/setupService";
import { setLanguage } from "../src/i18n";

beforeEach(() => {
  setLanguage("en");
  notices.length = 0;
});

describe("when the guide is due and seen", () => {
  it("is due until a version of the guide was seen (the setting, per vault)", () => {
    expect(fakePlugin().service.due()).toBe(true);
    expect(fakePlugin({ settings: { setupSeen: SETUP_VERSION } }).service.due()).toBe(false);
  });
  it("seen() writes the version once", () => {
    const { service, saves } = fakePlugin();
    service.seen();
    service.seen();
    expect(saves).toEqual([{ setupSeen: SETUP_VERSION }]);
    expect(service.due()).toBe(false);
  });
  it("tells the host whether this is an existing user", () => {
    expect(fakePlugin({ returning: true }).service.host().returning).toBe(true);
    expect(fakePlugin().service.host().returning).toBe(false);
  });
});

describe("example recipe", () => {
  it("is created in the recipe folder in the language of the notes and reads back", async () => {
    const { service, texts } = fakePlugin({ settings: { folder: "Recipes", noteFormat: "de" } });
    const r = await service.host().addExample();
    expect(r).toEqual({ ok: true, path: "Recipes/Einfache Tomatensuppe.md" });
    const recipe = parseRecipe("Recipes/Einfache Tomatensuppe.md", texts.get("Recipes/Einfache Tomatensuppe.md")!);
    expect(recipe.title).toBe(exampleRecipe("de").title);
    expect(recipe.ingredients[0].ingredients).toContain("1 Zwiebel");
    expect(notices.some((n) => n.includes("Einfache Tomatensuppe"))).toBe(true);
  });
  it("comes with its picture as the cover, saved next to imported covers (#228)", async () => {
    const { service, files, texts } = fakePlugin({ settings: { folder: "Recipes", noteFormat: "de" } });
    await service.host().addExample();
    expect(files.has("Recipes/Bilder/Einfache Tomatensuppe Titelbild.svg")).toBe(true);
    const recipe = parseRecipe("Recipes/Einfache Tomatensuppe.md", texts.get("Recipes/Einfache Tomatensuppe.md")!);
    expect(recipe.image).toBe("Einfache Tomatensuppe Titelbild.svg");
  });
  it("is English for English notes", async () => {
    const { service } = fakePlugin({ settings: { noteFormat: "en" } });
    expect(await service.host().addExample()).toEqual({ ok: true, path: "Recipes/Simple Tomato Soup.md" });
  });
  it("never overwrites: it takes the next free name, also for a name that differs in case", async () => {
    const { service, texts } = fakePlugin({
      files: { "Recipes/Simple Tomato Soup.md": "my own soup", "Recipes/simple tomato soup 2.md": "" },
      settings: { noteFormat: "en" },
    });
    expect(await service.host().addExample()).toEqual({ ok: true, path: "Recipes/Simple Tomato Soup 3.md" });
    expect(texts.get("Recipes/Simple Tomato Soup.md")).toBe("my own soup");
  });
  it("answers with a message when the note cannot be created", async () => {
    const broken = fakePlugin({ settings: { noteFormat: "en" } });
    broken.plugin.app.vault.create = () => Promise.reject(new Error("Disk full."));
    const r = await new SetupService(broken.plugin as never, false).host().addExample();
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain("Disk full.");
  });
  it("takes its picture away again when the note cannot be created", async () => {
    const broken = fakePlugin({ settings: { noteFormat: "en" } });
    const trashed: string[] = [];
    broken.plugin.app.vault.create = () => Promise.reject(new Error("Disk full."));
    (broken.plugin.app as { fileManager: unknown }).fileManager = {
      trashFile: (f: { path: string }) => Promise.resolve(void trashed.push(f.path)),
    };
    const r = await new SetupService(broken.plugin as never, false).host().addExample();
    expect(!r.ok && r.message).toContain("Disk full.");
    expect(trashed).toEqual(["Recipes/Bilder/Simple Tomato Soup Titelbild.svg"]);
  });
});

describe("folders", () => {
  const recipe = "## Zutaten\n- 1 Ei";
  const vault = {
    "Kochen/a.md": recipe,
    "Kochen/b.md": recipe,
    "Recipes/c.md": recipe,
    "Einkaufsliste.md": recipe,
  };
  it("lists the fullest folder first and flags a folder that is missing", () => {
    const { service } = fakePlugin({ files: vault, settings: { folder: "Gone" } });
    expect(
      service
        .host()
        .folders()
        .map((f) => [f.path, f.recipes, f.exists]),
    ).toEqual([
      ["Kochen", 2, true],
      ["Recipes", 1, true],
      ["Gone", 0, false],
    ]);
  });
  it("offers to create a folder only when the folder of the settings is missing, or holds no recipe and the default is missing", () => {
    expect(
      fakePlugin({ settings: { folder: "Gone" } })
        .service.host()
        .createOffer(0),
    ).toBe("Gone");
    expect(
      fakePlugin({ files: vault, settings: { folder: "Kochen" } })
        .service.host()
        .createOffer(2),
    ).toBeNull();
    expect(
      fakePlugin({ files: ["Kochen/x.png"], settings: { folder: "Kochen" } })
        .service.host()
        .createOffer(0),
    ).toBe("Recipes");
    expect(
      fakePlugin({ files: ["Recipes/a.md"], settings: { folder: "Recipes" } })
        .service.host()
        .createOffer(0),
    ).toBeNull();
  });
  it("creates the folder, then changes the setting; the top level stays the top level", async () => {
    const a = fakePlugin();
    expect(await a.service.host().setFolder("Recipes", true)).toBe(true);
    expect(a.plugin.changeFolder).toHaveBeenCalledWith("Recipes");
    const b = fakePlugin({ files: ["top.md"] });
    await b.service.host().setFolder("");
    expect(b.plugin.changeFolder).toHaveBeenCalledWith("");
  });
});

describe("the automatic place of a new installation (ADR 0015)", () => {
  it("offers the automatic place when it is missing, and accepting it stays automatic: no path is stored", async () => {
    const a = fakePlugin({ settings: { folderAuto: true } });
    expect(a.service.host().folder).toBe("Recipes");
    expect(a.service.host().createOffer(0)).toBe("Recipes");
    expect(await a.service.host().setFolder("Recipes", true)).toBe(true);
    expect(a.plugin.changeFolder).not.toHaveBeenCalled();
    expect(a.saves).toEqual([]);
    expect(a.plugin.settings.folderAuto).toBe(true);
  });
  it("offers no other place while the folder is automatic and exists", () => {
    const a = fakePlugin({ files: ["Recipes/a.md"], settings: { folderAuto: true } });
    expect(a.service.host().createOffer(0)).toBeNull();
  });
  it("a place the user picks or types is stored and explicit", async () => {
    const a = fakePlugin({ settings: { folderAuto: true } });
    await a.service.host().setFolder("Rezepte", true);
    expect(a.plugin.changeFolder).toHaveBeenCalledWith("Rezepte");
    expect(a.plugin.settings.folderAuto).toBe(false);
  });
});

describe("how recipes are imported", () => {
  it("tells the way of the current settings", () => {
    const way = (o: Parameters<typeof fakePlugin>[0]) => fakePlugin(o).service.host().way;
    expect(way({ settings: { processor: "auto" } })).toBe("none");
    expect(way({ settings: { processor: "auto" }, claude: true })).toBe("processor");
    expect(way({ settings: { processor: "ai" } })).toBe("ai");
  });
  it("Without AI over a set up processor writes none; over Automatic with nothing set up it writes nothing", () => {
    const a = fakePlugin({ settings: { processor: "claude" }, claude: true });
    a.service.host().useNone();
    expect(a.saves).toEqual([{ processor: "none" }]);
    const b = fakePlugin();
    b.service.host().useNone();
    expect(b.saves).toEqual([]);
  });
});

describe("the own AI", () => {
  const openai = {
    aiProvider: "openai" as const,
    aiEndpoint: "https://api.openai.com/v1",
    aiModel: "mine",
    aiPreset: "openai",
  };
  it("Test saves nothing: it asks for the draft, with the typed key", async () => {
    const { service, plugin, saves, secretWrites } = fakePlugin();
    await service.host().testAi({ preset: "mistral", key: "key-1" });
    expect(saves).toEqual([]);
    expect(secretWrites).toEqual([]);
    expect(plugin.settings.aiEndpoint).toBe("");
    const [candidate] = plugin.aiService.testAi.mock.calls[0] as [{ fields: Record<string, string>; key: string }];
    expect(candidate.key).toBe("key-1");
    expect(candidate.fields).toMatchObject({ aiEndpoint: "https://api.mistral.ai/v1", aiPreset: "mistral" });
  });
  it("Use this AI saves provider, model and key, binds the key to that address and sets the way", async () => {
    const { service, plugin, saves, secretWrites, local } = fakePlugin();
    expect(await service.host().useAi({ preset: "mistral", key: "key-123" })).toBe(true);
    expect(saves).toContainEqual(
      expect.objectContaining({ aiPreset: "mistral", aiEndpoint: "https://api.mistral.ai/v1" }),
    );
    expect(secretWrites).toEqual([["better-cooking-ai-key", "key-123"]]);
    expect(local.get("better-cooking-ai-key-host")).toBe("https://api.mistral.ai");
    // "Automatic" with a ready AI already is the own AI: the setting stays as it is.
    expect(plugin.settings.processor).toBe("auto");
    expect(service.host().way).toBe("ai");
  });
  it("Use this AI writes only the AI being edited (not main): its settings, its key slot and its binding", async () => {
    const t = fakePlugin({ editing: "ab12cd34", key: { value: "key-main", origin: "https://api.openai.com" } });
    expect(await t.service.host().useAi({ preset: "mistral", key: "key-b" }, { keepWay: true })).toBe(true);
    expect(t.secretWrites).toEqual([["better-cooking-ai-key-ab12cd34", "key-b"]]);
    expect(t.flatSaves.map(([id]) => id)).toEqual(["ab12cd34"]);
    expect(t.others.get("ab12cd34")).toMatchObject({ aiPreset: "mistral", aiEndpoint: "https://api.mistral.ai/v1" });
    expect(t.local.get("better-cooking-ai-key-host-ab12cd34")).toBe("https://api.mistral.ai");
    // The first AI keeps its key, its binding and its settings.
    expect(t.secrets.get("better-cooking-ai-key")).toBe("key-main");
    expect(t.local.get("better-cooking-ai-key-host")).toBe("https://api.openai.com");
    expect(t.plugin.settings.aiPreset).toBe("");
  });
  it("offers the key of another AI of the same address, and takes it over into the slot of the AI being edited", async () => {
    const t = fakePlugin({
      editing: "ab12cd34",
      settings: openai,
      key: { value: "key-main", origin: "https://api.openai.com" },
    });
    t.others.set("ab12cd34", {});
    const host = t.service.host();
    // Nothing offered for another provider; the key of the first AI for its own address.
    expect(host.ai("mistral").sources).toEqual([]);
    expect(host.ai("openai").sources).toEqual([{ id: "main", label: "Main AI" }]);
    expect(await host.useKeyOf?.("main", { preset: "openai", key: "", model: "mine" })).toBe(true);
    expect(t.secretWrites).toEqual([["better-cooking-ai-key-ab12cd34", "key-main"]]);
    expect(t.others.get("ab12cd34")).toMatchObject({ aiPreset: "openai", aiModel: "mine" });
    expect(t.local.get("better-cooking-ai-key-host-ab12cd34")).toBe("https://api.openai.com");
    expect(t.secrets.get("better-cooking-ai-key")).toBe("key-main");
    expect(host.ai("openai").state).toBe("ok");
  });
  it("says so and writes no key when the key cannot be taken over", async () => {
    const t = fakePlugin({
      editing: "ab12cd34",
      settings: openai,
      key: { value: "key-main", origin: "https://api.openai.com" },
    });
    t.others.set("ab12cd34", {});
    expect(await t.service.host().useKeyOf?.("main", { preset: "mistral", key: "" })).toBe(false);
    expect(t.secretWrites).toEqual([]);
    expect(notices).toEqual(["AI key could not be saved."]);
  });
  it("the whole guide sets up the default AI, not the one chosen in the list", async () => {
    const t = fakePlugin({ editing: "ab12cd34", key: { value: "key-main", origin: "https://api.openai.com" } });
    const host = t.service.host();
    host.wholeGuide?.();
    expect(await host.useAi({ preset: "mistral", key: "key-new" }, { keepWay: true })).toBe(true);
    expect(t.flatSaves.map(([id]) => id)).toEqual(["main"]);
    expect(t.secretWrites).toEqual([["better-cooking-ai-key", "key-new"]]);
    expect(t.others.has("ab12cd34")).toBe(false);
  });
  it("Use this AI writes the processor when another way is chosen", async () => {
    const { service, plugin } = fakePlugin({ settings: { processor: "none" } });
    expect(await service.host().useAi({ preset: "mistral", key: "key-123" })).toBe(true);
    expect(plugin.settings.processor).toBe("ai");
  });
  it("Use this AI writes nothing when it cannot be used: no key, no model, or a key of another address", async () => {
    const none = fakePlugin();
    expect(await none.service.host().useAi({ preset: "mistral", key: "" })).toBe(false);
    const noModel = fakePlugin();
    expect(await noModel.service.host().useAi({ preset: "lmstudio", key: "", model: "" })).toBe(false);
    const foreign = fakePlugin({
      settings: openai,
      key: { value: "old", origin: "https://api.openai.com" },
    });
    expect(await foreign.service.host().useAi({ preset: "mistral", key: "" })).toBe(false);
    for (const t of [none, noModel, foreign]) expect(t.saves).toEqual([]);
    expect(foreign.secretWrites).toEqual([]);
  });
  it("a saved key counts only for the address it is bound to", async () => {
    const same = fakePlugin({ settings: openai, key: { value: "k", origin: "https://api.openai.com" } });
    expect(await same.service.host().useAi({ preset: "openai", key: "" })).toBe(true);
    expect(same.secretWrites).toEqual([]);
    const test = fakePlugin({ settings: openai, key: { value: "k", origin: "https://api.openai.com" } });
    await test.service.host().testAi({ preset: "mistral", key: "" });
    expect(test.plugin.aiService.testAi).toHaveBeenCalledWith(expect.objectContaining({ key: "" }), "main");
  });
  it("a new key never keeps the old binding: if the settings are not the chosen address after saving, it is unconfirmed", async () => {
    const t = fakePlugin({ settings: openai, key: { value: "old", origin: "https://api.openai.com" } });
    // The write of the provider does not take (another device, a failed write): the settings stay at OpenAI.
    t.plugin.save.mockImplementation(() => Promise.resolve());
    expect(await t.service.host().useAi({ preset: "mistral", key: "new-key" })).toBe(true);
    expect(t.secrets.get("better-cooking-ai-key")).toBe("new-key");
    expect(t.local.get("better-cooking-ai-key-host")).toBeNull();
    expect(t.plugin.aiService.aiKeyUse(undefined, undefined, "main").state).not.toBe("ok");
  });
  it("when the secret storage fails nothing else is written and the answer is no", async () => {
    const t = fakePlugin({ settings: { ...openai, processor: "none" } });
    t.plugin.app.secretStorage.setSecret = () => {
      throw new Error("locked");
    };
    expect(await t.service.host().useAi({ preset: "mistral", key: "k" })).toBe(false);
    expect(t.saves.filter((x) => !Object.keys(x).length)).toHaveLength(1); // the refresh of storeSecret
    expect(t.plugin.settings).toMatchObject({ ...openai, processor: "none" });
    expect(notices.some((n) => n.includes("AI key"))).toBe(true);
  });
  it("an invalid address or a missing model is not usable (the readiness rule of the plugin)", async () => {
    const t = fakePlugin({
      settings: { aiProvider: "openai", aiEndpoint: "ftp://x", aiModel: "m", aiPreset: "other" },
    });
    expect(await t.service.host().useAi({ preset: "other", key: "k" })).toBe(false);
  });
  it("tells the key state for the chosen provider: a saved key is the other provider's", () => {
    const t = fakePlugin({ settings: openai, key: { value: "k", origin: "https://api.openai.com" } });
    const host = t.service.host();
    expect(host.ai().state).toBe("ok");
    expect(host.ai("openai").state).toBe("ok");
    expect(host.ai("mistral")).toMatchObject({ state: "foreign", host: "https://api.openai.com", needsKey: true });
    expect(host.ai("ollama").needsKey).toBe(false);
  });
  it("a provider without a suggested model (LM Studio) takes the typed model", async () => {
    const { service, plugin } = fakePlugin();
    expect(await service.host().useAi({ preset: "lmstudio", key: "", model: "my-local-model" })).toBe(true);
    expect(plugin.settings).toMatchObject({
      aiPreset: "lmstudio",
      aiEndpoint: "http://localhost:1234/v1",
      aiModel: "my-local-model",
    });
  });
  it("shows the model that is set, for the field of a provider without a suggestion", () => {
    expect(fakePlugin({ settings: openai }).service.host().ai()).toMatchObject({ preset: "openai", model: "mine" });
  });
});
