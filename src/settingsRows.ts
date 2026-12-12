// Building blocks of the settings tab (src/settingsTab.ts): row types, recipe folder, secrets, folder suggestions.
import { AbstractInputSuggest, App as ObsidianApp, normalizePath, Setting, TFolder } from "obsidian";
import type BetterCookingPlugin from "./main";
import { cleanFolder, folderMissing } from "./folder";
import { secretState, settingDesc } from "./settingsSpec";
import { specById } from "./settingsSpecs";
import type { SettingsStore } from "./settingsStore";
import { tr } from "./i18n";
import { AI_KEY_ID } from "./ai";
import { keyOffers } from "./settingsAiList";

/** One row: name and description for rendering and search, `render` adds the controls (what it returns is ignored: a
 * `Setting` is thenable, so it must not stand where `void` is expected). */
export interface Row {
  name: string;
  desc?: string;
  aliases?: string[];
  visible?: () => boolean;
  render: (s: Setting) => unknown;
}

export interface Group {
  heading?: string;
  /** Text below the heading. */
  intro?: string;
  rows: Row[];
}

/** What a row needs from the tab: the app, the plugin and a way to update other rows after a change. */
export interface RowContext {
  app: ObsidianApp;
  plugin: BetterCookingPlugin;
  /** The same store the page "Settings" of the view uses (#250). */
  store: SettingsStore;
  /** Brings all registered descriptions up to date. */
  refresh: () => void;
  /** Registers a function that refresh() calls. */
  onRefresh: (f: () => void) => void;
  /** Draws the whole tab again (for rows whose fields change by another row, or that show or hide rows). */
  redraw: () => void;
}

/** Recipe folder with suggestions from the vault; saved when leaving the field, not on every keystroke. */
export function folderRow(ctx: RowContext): Row {
  const p = ctx.plugin;
  const existing = (path: string) => !folderMissing(path, ctx.app.vault.getFolderByPath(path) !== null);
  return {
    name: tr(specById("folder").name),
    desc: settingDesc(specById("folder"), ctx.store),
    render: (s) => {
      const describe = (path: string) =>
        s.setDesc(existing(path) ? settingDesc(specById("folder"), ctx.store) : tr("setFolderMissing", { path }));
      describe(p.resolvedFolder());
      s.addSearch((search) => {
        // Empty is "automatic" (ADR 0015): the placeholder names the place that gives. A typed path is explicit, "/" is the top level.
        search
          .setPlaceholder(p.lists.layout.automaticFolder())
          .setValue(p.settings.folderAuto ? "" : p.settings.folder || "/");
        const apply = async () => {
          const typed = search.getValue().trim();
          if (!typed) {
            describe(p.lists.layout.automaticFolder());
            if (!p.settings.folderAuto) await p.useAutomaticFolder();
            return;
          }
          const folder = cleanFolder(normalizePath(typed));
          search.setValue(folder || "/");
          describe(folder);
          if (p.settings.folderAuto || folder !== p.settings.folder) await p.changeFolder(folder);
        };
        new FolderSuggest(ctx.app, search.inputEl, () => void apply());
        search.inputEl.addEventListener("change", () => void apply());
      });
    },
  };
}

/** Input for a secret in Obsidian's secret storage: never shown, only replaced or removed. */
export function secretRow(ctx: RowContext, id: string, name: string, description: string, placeholder: string): Row {
  return {
    name,
    desc: description,
    render: (s) => {
      let input: HTMLInputElement | undefined;
      let remove: HTMLElement | undefined;
      const describe = () => {
        const stored = ctx.store.secretSaved(id);
        s.setDesc(`${description} ${secretState(ctx.store, id)}`);
        if (input) input.placeholder = stored ? tr("setSecretReplace") : placeholder;
        remove?.toggle(stored);
      };
      const store = (value: string) => {
        ctx.store.setSecret(id, name, value);
        describe();
        ctx.refresh();
      };
      s.addText((t) => {
        input = t.inputEl;
        t.inputEl.type = "password";
        t.inputEl.autocomplete = "off";
        t.inputEl.addEventListener("change", () => {
          const v = t.getValue().trim();
          t.setValue("");
          if (v) store(v);
        });
      });
      // The key of an AI: where another AI of the same address has a key here, offer to use it (#571).
      const offers = id === AI_KEY_ID ? keyOffers(ctx.store.aiList?.(), ctx.store.secretSaved(id)) : undefined;
      for (const src of offers?.sources ?? [])
        s.addButton((b) =>
          b.setButtonText(tr("aiListUseKey", { name: src.label })).onClick(() => {
            ctx.store.aiList?.().copyKey(src.id, offers!.to);
            ctx.redraw();
          }),
        );
      s.addButton((b) => {
        remove = b.buttonEl;
        b.setButtonText(tr("setRemove")).onClick(() => store(""));
      });
      describe();
    },
  };
}

/** Folder suggestions while typing (Obsidian's standard for path fields). */
class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(
    app: ObsidianApp,
    private field: HTMLInputElement,
    private chosen: () => void,
  ) {
    super(app, field);
  }

  getSuggestions(input: string): TFolder[] {
    const q = input.toLowerCase();
    return this.app.vault
      .getAllFolders()
      .filter((f) => f.path.toLowerCase().includes(q))
      .slice(0, 50);
  }

  renderSuggestion(folder: TFolder, el: HTMLElement) {
    el.setText(folder.path);
  }

  selectSuggestion(folder: TFolder) {
    this.field.value = folder.path;
    this.field.trigger("input");
    this.close();
    this.chosen();
  }
}
