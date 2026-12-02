// The Stores note (issue #238, ADR 0012) in the vault: reading it and one change at a time. A thin layer over src/storesNote.ts and
// src/storesEdit.ts; which file it is, is decided like for the lists (`ListFiles.choice("storesNote")` in src/listFiles.ts). Every change is
// one `vault.process` that finds its lines again by their text and checks what the page saw, so a note that changed in the meantime (sync,
// the user) is never overwritten with old text; the result says why nothing was written. Tested in tests/storesService.test.ts.
import { Notice, type App } from "obsidian";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import type { ListFiles } from "./listFiles";
import { defaultMatches } from "./listNoteResolve";
import { NOTE_WORDS, type NoteLang } from "./noteFormat";
import type { PriceCatalogs } from "./priceCatalogService";
import { cleanStoreName } from "./shopping";
import { editStoresNote, type EditResult, type StoresEdit } from "./storesEdit";
import { storeId } from "./storesNote";
import { changeNote, findFile } from "./vaultNames";

/** What the service needs from the plugin. */
export interface StoresHost {
  app: App;
  noteLang: () => NoteLang;
  lists: Pick<ListFiles, "settle" | "storesPath">;
  /** Stores the path of the note in the settings (a note under a name that is no default is only found that way). */
  pin: (path: string) => Promise<void> | void;
  /** The fetched-prices notes: a renamed store's note is renamed, a removed store's note is trashed (ADR 0012). */
  catalogs?: Pick<PriceCatalogs, "follow" | "trash">;
}

export class StoresNotes {
  constructor(private host: StoresHost) {}

  private get vault() {
    return this.host.app.vault;
  }

  private get heading() {
    return `# ${NOTE_WORDS[this.host.noteLang()].storesNote}\n`;
  }

  /** Text of the note for the page; empty without a note. */
  async read(): Promise<string> {
    await this.host.lists.settle();
    const file = findFile(this.vault, this.host.lists.storesPath());
    return file ? this.vault.cachedRead(file) : "";
  }

  /**
   * One change of the page: the new text and why it was or was not written (undefined if writing failed). A missing note is created
   * (with its title) only by a change that writes something.
   */
  async edit(edit: StoresEdit): Promise<EditResult | undefined> {
    await this.host.lists.settle();
    const path = this.host.lists.storesPath();
    const lang = this.host.noteLang();
    try {
      if (!findFile(this.vault, path)) {
        const would = editStoresNote(this.heading, edit, lang);
        if (would.reason !== "written") return { text: "", reason: would.reason };
        // A name that is no default name (the defaults are held by recipes) is stored with the first write, so it is found again.
        if (defaultMatches([path.slice(path.lastIndexOf("/") + 1)], "storesNote").length === 0)
          await this.host.pin(path);
      }
      let reason = "noop" as EditResult["reason"];
      let seen = "";
      const text = await changeNote(this.vault, path, (before) => {
        seen = before;
        const r = editStoresNote(before || this.heading, edit, lang);
        reason = r.reason;
        return r.text;
      });
      if (reason === "written") await this.followCatalogs(edit, seen, text);
      return { text, reason };
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /** The note of a store that was renamed or removed follows (the Stores note is written already; a failure here is only a notice). */
  private async followCatalogs(edit: StoresEdit, before: string, after: string): Promise<void> {
    const catalogs = this.host.catalogs;
    if (!catalogs) return;
    if (edit.kind === "removeStore") await catalogs.trash(before, storeId(cleanStoreName(edit.name)));
    else if (edit.kind === "saveStore" && edit.was !== undefined) {
      const stays = await catalogs.follow(
        before,
        after,
        storeId(cleanStoreName(edit.was)),
        storeId(cleanStoreName(edit.name)),
      );
      // The note could not be renamed: the link of the store goes back to it, so the store keeps its prices.
      if (stays !== undefined) await this.edit({ kind: "pricesLink", name: edit.name, base: stays });
    }
  }

  /** Opens the note itself in a tab (for power users); creates it with its title if missing, never over existing text. */
  async open(): Promise<void> {
    await this.host.lists.settle();
    const path = this.host.lists.storesPath();
    if (!findFile(this.vault, path)) await changeNote(this.vault, path, (t) => t || this.heading);
    const file = findFile(this.vault, path);
    if (file) await this.host.app.workspace.getLeaf("tab").openFile(file);
  }
}
