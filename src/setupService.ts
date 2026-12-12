// The first-start guide (#195) in the plugin: the host the page gets (src/ui/setupHost.ts). Everything it writes goes through
// the functions the settings tab uses (settings via `save`, the folder via `changeFolder`, the AI key via `storeSecret`,
// the connection test via `testConnection`, notes via `saveRecipe`); what to write is decided by the pure rules in
// src/setup.ts. Nothing is sent by the guide itself: the connection test runs only when the user presses its button.
import { Notice } from "obsidian";
import type BetterCookingPlugin from "./main";
import { aiReady, type AiSettings } from "./ai";
import { keyOrigin } from "./aiKeyBinding";
import { secretIdOf } from "./aiProfiles";
import { aiKeyNeeded, currentPreset } from "./aiPresets";
import { exampleRecipe } from "./exampleRecipe";
import { exampleCover } from "./exampleCover";
import { errorText } from "./failedText";
import { folderMissing } from "./folder";
import { tr } from "./i18n";
import { saveRecipe } from "./localImport";
import {
  SETUP_VERSION,
  aiCandidate,
  aiPresetWrite,
  type AiFields,
  aiUseWay,
  importWay,
  processorForWay,
  setupDue,
} from "./setup";
import { countRecipes, folderChoices, rankFolders, type NoteInfo } from "./setupFolders";
import { storeSecret } from "./secretSave";
import type { SetupHost } from "./ui/setupHost";
import { ensureFolder } from "./vaultNames";

/** The address and model of the AI settings. */
const aiOf = (f: AiFields): AiSettings => ({ provider: f.aiProvider, endpoint: f.aiEndpoint, model: f.aiModel });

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
    // The guide and the guided change "Change AI" edit the AI chosen in the list "My AIs" (ADR 0022 plan step 3); a new
    // installation has none, so the first AI is made as `main`.
    const editing = () => p.aiService.editingId();
    const edited = () => ({ ...p.settings, ...p.aiService.flat(editing()) });
    const vault = p.app.vault;
    const exists = (path: string) => !folderMissing(path, !!vault.getFolderByPath(path));
    return {
      due: this.due(),
      returning: !this.newInstall,
      // Read live: the page "Setup" (#219) shows the new value after a step saved.
      get language() {
        return p.settings.language;
      },
      get noteFormat() {
        return p.settings.noteFormat;
      },
      get folder() {
        return p.resolvedFolder();
      },
      get folderExists() {
        return exists(p.resolvedFolder());
      },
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
        const ranked = rankFolders(counts, p.resolvedFolder());
        return folderChoices(ranked, p.resolvedFolder(), p.lists.layout.automaticFolder()).map((c) => ({
          ...c,
          exists: exists(c.path),
        }));
      },
      createOffer: (total) => {
        const folder = p.resolvedFolder();
        if (!exists(folder)) return folder;
        // A place the user chose that holds no recipe: offer the automatic place if it is free. The automatic place itself is never "another" place.
        const auto = p.lists.layout.automaticFolder();
        return total === 0 && !p.settings.folderAuto && folder !== auto && !exists(auto) ? auto : null;
      },
      ai: (preset) => {
        const fields = preset ? aiCandidate(edited(), { preset }) : edited();
        const use = p.aiService.aiKeyUse(aiOf(fields), fields.aiPreset, editing());
        return {
          preset: currentPreset(fields).id,
          needsKey: aiKeyNeeded(fields),
          state: use.state,
          host: use.host,
          ready: p.aiService.ready(editing()),
          model: edited().aiModel,
          sources: aiKeyNeeded(fields)
            ? p.aiService.keySources(editing(), aiOf(fields)).map((id) => ({
                id,
                label: p.aiService.labels().get(id) ?? id,
              }))
            : [],
        };
      },
      wholeGuide: () => p.aiService.stopEditing(),
      setLanguage: (language) => void p.save({ language }),
      setNoteFormat: (noteFormat) => void p.save({ noteFormat }),
      setFolder: async (path, create) => {
        try {
          if (create) await ensureFolder(vault, path, path);
        } catch {
          new Notice(tr("setupFolderFailed"));
          return false;
        }
        // The automatic place the user accepts stays automatic: no path is stored (ADR 0015 point 7).
        if (!(p.settings.folderAuto && path === p.resolvedFolder())) await p.changeFolder(path);
        return true;
      },
      useNone: () => {
        const next = processorForWay("none", p.settings.processor, p.processorInfo().ready);
        if (next) void p.save({ processor: next });
      },
      confirmKey: () => {
        p.aiService.bindAiKey(true, editing());
        void p.save({});
      },
      useKeyOf: async (from, draft) => {
        const id = editing();
        const write = aiPresetWrite(edited(), draft);
        if (write) await p.aiService.saveFlat(id, write);
        const ok = p.aiService.copyKey(from, id);
        if (!ok) new Notice(tr("setSecretFailed", { name: tr("setAiKey") }));
        return ok;
      },
      testAi: (draft) => p.aiService.testAi({ fields: aiCandidate(edited(), draft), key: draft.key }, editing()),
      useAi: async (draft, o) => {
        const id = editing();
        const fields = aiCandidate(edited(), draft);
        const ai = aiOf(fields);
        const hasKey = !!draft.key || p.aiService.aiKeyUse(ai, fields.aiPreset, id).state === "ok";
        if (!aiReady(ai, hasKey, aiKeyNeeded(fields))) return false;
        // The key first: if the secret storage fails nothing else has been written.
        if (draft.key) {
          const name = tr("setAiKey");
          if (!storeSecret(p, secretIdOf(id), name, draft.key, undefined, tr("setSecretStored", { name })))
            return false;
        }
        const write = aiPresetWrite(edited(), draft);
        if (write) await p.aiService.saveFlat(id, write);
        if (draft.key) {
          // Bound to the address of the chosen provider, and only if the settings are that address now; otherwise the key is
          // "unconfirmed" (no old binding stays with the new secret).
          const origin = keyOrigin(ai);
          p.aiService.bindAiKey(!!origin && keyOrigin(p.aiService.ai(id)) === origin, id);
        }
        const next = o?.keepWay ? null : aiUseWay(p.settings.processor, p.processorInfo().ready);
        if (next) await p.save({ processor: next });
        return true;
      },
      addExample: async () => {
        try {
          const format = p.noteFormat();
          const saved = await saveRecipe(p.app, await p.writeFolder(), exampleRecipe(format.lang), {
            extraProperties: p.extraProperties(format),
            format,
            coverFile: exampleCover(),
          });
          new Notice(tr("setupExampleAdded", { title: saved.title }));
          return { ok: true, path: saved.path };
        } catch (e) {
          return { ok: false, message: tr("setupExampleFailed", { error: errorText(e, 80) }) };
        }
      },
      seen: () => this.seen(),
    };
  }
}
