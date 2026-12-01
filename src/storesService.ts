// The Stores note (issue #238, ADR 0012) in the vault: which file it is, reading it and one change at a time. A thin layer over
// src/storesNote.ts and src/storesEdit.ts, like the list notes in src/listNotes.ts. The file is found like a list note (`resolveListNote`,
// `findFile`): the setting, otherwise an existing `Läden.md` / `Stores.md` next to the shopping list, otherwise the default of the note
// language there. Every change is one `vault.process` that finds its lines again by their text, so a note that changed in the
// meantime (sync, the user) is never overwritten with old text. Tested in tests/storesService.test.ts.
import { Notice, normalizePath, type App } from "obsidian";
import { errorText } from "./failedText";
import { joinPath } from "./folder";
import { tr } from "./i18n";
import { resolveListNote, withExtension, type ListFile } from "./listNoteResolve";
import { NOTE_WORDS, type NoteLang } from "./noteFormat";
import { applyStoresEdit, type StoresEdit } from "./storesEdit";
import { changeNote, findFile } from "./vaultNames";

/** What the service needs from the plugin. */
export interface StoresHost {
  app: App;
  noteLang: () => NoteLang;
  /** The shopping list note: the Stores note lies next to it by default. */
  shoppingListPath: () => string;
  /** The path set by the user ("" = find it by its default names). */
  own: () => string;
}

export class StoresNotes {
  constructor(private host: StoresHost) {}

  /** The note: the path of the setting, an existing note with a default name next to the shopping list, or the default of the note language. */
  path(): string {
    const own = this.host.own().trim();
    const list = normalizePath(this.host.shoppingListPath());
    const cut = list.lastIndexOf("/");
    const dir = cut < 0 ? "" : list.slice(0, cut);
    const found: ListFile[] = own
      ? []
      : [...new Set((["de", "en"] as const).map((l) => withExtension(NOTE_WORDS[l].storesNote)))]
          .map((name) => findFile(this.host.app.vault, joinPath(dir, name)))
          .filter((f) => !!f)
          .filter((f, i, all) => all.findIndex((g) => g.path === f.path) === i)
          .map((f) => ({ path: f.path, mtime: f.stat.mtime }));
    const { path } = resolveListNote(own, "storesNote", this.host.noteLang(), found);
    return normalizePath(own || found.length ? path : joinPath(dir, path));
  }

  /** Text of the note for the page; empty without a note. */
  async read(): Promise<string> {
    const file = findFile(this.host.app.vault, this.path());
    return file ? this.host.app.vault.cachedRead(file) : "";
  }

  /** One change of the page; the new text and whether it changed (undefined if writing failed). The note is only created by a change that writes. */
  async edit(edit: StoresEdit): Promise<{ text: string; changed: boolean } | undefined> {
    const path = this.path();
    const lang = this.host.noteLang();
    try {
      const heading = `# ${NOTE_WORDS[lang].storesNote}\n`;
      // A change that does nothing creates no note (a removal from a note that is not there).
      if (!findFile(this.host.app.vault, path) && applyStoresEdit(heading, edit, lang) === heading)
        return { text: "", changed: false };
      let changed = false;
      const text = await changeNote(this.host.app.vault, path, (before) => {
        const from = before || heading;
        const after = applyStoresEdit(from, edit, lang);
        changed = after !== before;
        return after;
      });
      return { text, changed };
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /** Opens the note itself in a tab (for power users); creates it with its title if missing. */
  async open(): Promise<void> {
    const path = this.path();
    if (!findFile(this.host.app.vault, path))
      await changeNote(this.host.app.vault, path, () => `# ${NOTE_WORDS[this.host.noteLang()].storesNote}\n`);
    const file = findFile(this.host.app.vault, path);
    if (file) await this.host.app.workspace.getLeaf("tab").openFile(file);
  }
}
