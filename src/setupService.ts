// The first-start guide (#195) in the plugin: the host the page gets (src/ui/setupHost.ts). Everything it writes goes through
// the functions the settings tab uses (settings via `save`, the folder via `changeFolder`, the AI key via `storeSecret`,
// the connection test via `testConnection`, notes via `saveRecipe`); what to write is decided by the pure rules in
// src/setup.ts. Nothing is sent by the guide itself: the connection test runs only when the user presses its button.
import { Notice } from "obsidian";
import type BetterCookingPlugin from "./main";
import { AI_KEY_ID } from "./ai";
import { testConnection } from "./aiImport";
import { aiKeyNeeded, currentPreset, presetName } from "./aiPresets";
import { exampleRecipe } from "./exampleRecipe";
import { errorText } from "./failedText";
import { DEFAULT_FOLDER, folderMissing } from "./folder";
import { tr } from "./i18n";
import { saveRecipe } from "./localImport";
import { SETUP_VERSION, aiPresetWrite, aiUseWay, importWay, processorForWay, setupDue } from "./setup";
import { countRecipes, rankFolders, type NoteInfo } from "./setupFolders";
import { storeSecret } from "./secretSave";
import { openSettingsTab } from "./settingsDialog";
import type { SetupHost } from "./ui/setupHost";
import { ensureFolder } from "./vaultNames";

export class SetupService {
  constructor(
    private plugin: BetterCookingPlugin,
    /** `isNewInstall` (src/installState.ts), decided once at start. */
    private newInstall: boolean,
  ) {}

  /** The guide has not been seen (or only an older version of it): it opens by itself, and "what is new" waits. */
  due(): boolean {
    return setupDue(this.plugin.settings.setupSeen);
  }

  /** The guide counts as seen (finished, skipped or left); written once, per vault. */
  seen() {
    if (this.due()) void this.plugin.save({ setupSeen: SETUP_VERSION });
  }

  host(): SetupHost {
    const p = this.plugin;
    const vault = p.app.vault;
    const exists = (path: string) => !folderMissing(path, !!vault.getFolderByPath(path));
    return {
      due: this.due(),
      returning: !this.newInstall,
      language: p.settings.language,
      noteFormat: p.settings.noteFormat,
      folder: p.settings.folder,
      get way() {
        return importWay(p.settings.processor, p.processorInfo().ready);
      },
      folders: () => {
        const notes: NoteInfo[] = vault.getMarkdownFiles().map((f) => {
          const cache = p.app.metadataCache.getFileCache(f);
          return {
            path: f.path,
            frontmatter: cache?.frontmatter,
            headings: cache?.headings?.map((h) => h.heading),
          };
        });
        const folders = vault
          .getAllFolders()
          .map((f) => f.path)
          .filter((path) => path !== "/");
        const counts = countRecipes(notes, folders, (path) => p.lists.isListNote(path), p.noteFormat().fields);
        return rankFolders(counts, p.settings.folder).map((c) => ({ ...c, exists: exists(c.path) }));
      },
      createOffer: () => {
        const folder = p.settings.folder;
        if (!exists(folder)) return folder;
        return folder !== DEFAULT_FOLDER && !exists(DEFAULT_FOLDER) ? DEFAULT_FOLDER : null;
      },
      ai: () => {
        const use = p.aiKeyUse();
        return {
          preset: currentPreset(p.settings).id,
          needsKey: aiKeyNeeded(p.settings),
          state: use.state,
          host: use.host,
          ready: p.aiAvailable(),
        };
      },
      setLanguage: (language) => void p.save({ language }),
      setNoteFormat: (noteFormat) => void p.save({ noteFormat }),
      setFolder: async (path, create) => {
        try {
          if (create) await ensureFolder(vault, path, path);
        } catch {
          new Notice(tr("setupFolderFailed"));
          return false;
        }
        await p.changeFolder(path);
        return true;
      },
      useNone: () => {
        const next = processorForWay("none", p.settings.processor, p.processorInfo().ready);
        if (next) void p.save({ processor: next });
      },
      saveAi: async ({ preset, key, model }) => {
        const write = aiPresetWrite(p.settings, preset);
        if (write) await p.save(write);
        // A preset without a suggested model (LM Studio): the model the user typed.
        if (model && !p.settings.aiModel.trim()) await p.save({ aiModel: model });
        // After the provider is set, so the key is bound to the address it is saved for (src/aiKeyBinding.ts).
        if (key)
          storeSecret(
            p,
            AI_KEY_ID,
            tr("setAiKey"),
            key,
            (v) => p.bindAiKey(!!v),
            tr("setSecretStored", { name: tr("setAiKey") }),
          );
      },
      confirmKey: () => {
        p.bindAiKey(true);
        void p.save({});
      },
      testAi: () =>
        testConnection(p.ai(), p.aiKeyUse(), aiKeyNeeded(p.settings), presetName(currentPreset(p.settings))),
      useAi: () => {
        const ready = p.aiAvailable();
        const next = aiUseWay(p.settings.processor, ready);
        if (next) void p.save({ processor: next });
        return ready;
      },
      addExample: async () => {
        try {
          const format = p.noteFormat();
          const saved = await saveRecipe(p.app, p.settings.folder, exampleRecipe(format.lang), {
            extraProperties: p.extraProperties(format),
            format,
          });
          new Notice(tr("setupExampleAdded", { title: saved.title }));
          return { ok: true, path: saved.path };
        } catch (e) {
          return { ok: false, message: tr("setupExampleFailed", { error: errorText(e, 80) }) };
        }
      },
      openSettings: () => openSettingsTab(p.app, p.manifest.id),
      seen: () => this.seen(),
    };
  }
}
