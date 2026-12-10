// A fake plugin for the tests of the first-start guide (#195): the real SetupService runs on it. The AI key rules are the
// real ones (src/aiKeyBinding.ts); every write is recorded, so a test can say what the guide wrote and what not.
// The test file must replace "obsidian" with the fake (`vi.mock("obsidian", () => import("./stubs/obsidianFake"))`).
import { vi } from "vitest";
import { fakeVault } from "./vaultFake";
import { DEFAULTS, type Settings } from "../src/settings";
import { AI_KEY_ID, aiReady, type AiSettings } from "../src/ai";
import { keyOrigin, keyUse, type KeyUse } from "../src/aiKeyBinding";
import { aiKeyNeeded } from "../src/aiPresets";
import { makeNoteFormat, type NoteFormat } from "../src/noteFormat";
import type { Ready } from "../src/processor";
import type { TestResult } from "../src/aiTest";
import { SetupService } from "../src/setupService";

export interface FakeOptions {
  files?: string[] | Record<string, string>;
  settings?: Partial<Settings>;
  /** Claude is set up. */
  claude?: boolean;
  /** A key is saved, bound to this origin ("" : saved but not bound). */
  key?: { value: string; origin?: string };
  /** The guide is for an existing user. */
  returning?: boolean;
}

export function fakePlugin(o: FakeOptions = {}) {
  const { vault, files, texts } = fakeVault(o.files ?? []);
  const saves: Partial<Settings>[] = [];
  const secretWrites: [string, string][] = [];
  const secrets = new Map<string, string>(o.key ? [[AI_KEY_ID, o.key.value]] : []);
  const local = new Map<string, unknown>(o.key?.origin ? [["better-cooking-ai-key-host", o.key.origin]] : []);
  const tests: unknown[] = [];
  // An existing device (explicit folder) unless a test asks for a new install's `folderAuto: true`.
  let settings: Settings = { ...DEFAULTS, folderAuto: false, noteFormat: "de", ...o.settings };
  const ai = (): AiSettings => ({
    provider: settings.aiProvider,
    endpoint: settings.aiEndpoint,
    model: settings.aiModel,
  });
  const aiKeyUse = (a = ai(), preset = settings.aiPreset): KeyUse =>
    keyUse(secrets.get(AI_KEY_ID) ?? null, local.get("better-cooking-ai-key-host"), a, preset);
  const aiAvailable = (): boolean => aiReady(ai(), !!aiKeyUse().key, aiKeyNeeded(settings));
  const plugin = {
    get settings() {
      return settings;
    },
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
      metadataCache: {
        getFileCache: (f: { path: string }) => ({
          headings: [{ heading: texts.get(f.path)?.includes("Zutaten") ? "Zutaten" : "x" }],
        }),
      },
      fileManager: {},
      secretStorage: {
        setSecret: (id: string, v: string) => {
          secretWrites.push([id, v]);
          secrets.set(id, v);
        },
      },
      loadLocalStorage: (k: string) => local.get(k),
      saveLocalStorage: (k: string, v: unknown) => local.set(k, v),
    },
    lists: { isListNote: (p: string) => p === "Einkaufsliste.md", layout: { automaticFolder: () => "Recipes" } },
    resolvedFolder: () => (settings.folderAuto ? "Recipes" : settings.folder),
    writeFolder: async () => (settings.folderAuto ? "Recipes" : settings.folder),
    noteFormat: (): NoteFormat => makeNoteFormat(settings.noteFormat === "en" ? "en" : "de").format,
    extraProperties: () => [] as [string, string][],
    secret: (id: string) => secrets.get(id) ?? null,
    aiService: {
      defaultId: () => "main",
      editingId: () => "main",
      saveFlat: (_id: string, change: Partial<Settings>) => plugin.save(change),
      ready: () => aiAvailable(),
      flat: () => ({
        aiProvider: settings.aiProvider,
        aiEndpoint: settings.aiEndpoint,
        aiModel: settings.aiModel,
        aiPreset: settings.aiPreset,
        aiPictures: settings.aiPictures,
        aiImageModel: settings.aiImageModel,
        aiPicturesFor: settings.aiPicturesFor,
      }),
      ai,
      aiKeyUse,
      aiAvailable,
      bindAiKey: (saved: boolean) => local.set("better-cooking-ai-key-host", saved ? keyOrigin(ai()) || null : null),
      testAi: vi.fn((c?: unknown): Promise<TestResult> => {
        tests.push(c);
        return Promise.resolve({ ok: true, kind: "ok", message: "Works: the AI answered with JSON." });
      }),
    },
    processorInfo: (): { ready: Ready } => ({ ready: { claude: !!o.claude, github: false, ai: aiAvailable() } }),
    changeFolder: vi.fn((folder: string) => {
      saves.push({ folder });
      settings = { ...settings, folder, folderAuto: false };
      return Promise.resolve();
    }),
    save: vi.fn((fresh: Partial<Settings>) => {
      saves.push(fresh);
      settings = { ...settings, ...fresh };
      return Promise.resolve();
    }),
    open: vi.fn(),
  };
  const service = new SetupService(plugin as never, !o.returning);
  return { plugin, service, files, texts, saves, secrets, secretWrites, local, tests };
}
