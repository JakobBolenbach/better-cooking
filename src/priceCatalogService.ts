// The fetched-prices notes in the vault (issue #238, ADR 0012, Storage and "Plugin writes added"): reading the note of every store for the plan,
// writing one (always through `changeNote`, one `vault.process` that sees the text it replaces), and following the Stores page when it renames
// or removes a store (`fileManager.renameFile` so links follow, `fileManager.trashFile` with the user's trash setting). The notes live in the
// subfolder `Preise/` / `Prices/` next to the Stores note; which one is decided by the folder that exists, else the note language. A store's
// note is found by the name its `- Prices:` link gives (only the name: the folder is always this one), else by the store's name. The plugin
// never overwrites a note that is not its own (no marker in the front matter), and never reads, renames or deletes a note in the folder that
// belongs to no store of the Stores note. A thin layer over src/priceCatalog.ts and src/priceCatalogNames.ts. Tested in tests/priceCatalogService.test.ts.

import { Notice, normalizePath, type App, type TFile } from "obsidian";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import type { ListFiles } from "./listFiles";
import type { NoteLang } from "./noteFormat";
import { FOLDER_NAMES, isCatalogText, type PriceCatalog } from "./priceCatalog";
import { catalogBaseName, catalogNames, linkBase, namedStore } from "./priceCatalogNames";
import { formatCatalog } from "./priceCatalogWrite";
import { parseStoresNote, type StoreInfo } from "./storesNote";
import { changeNote, findFile, findFolder, pathTaken } from "./vaultNames";

export interface CatalogHost {
  app: App;
  noteLang: () => NoteLang;
  lists: Pick<ListFiles, "settle" | "storesPath">;
}

/** What `update` did: written; the note there is not ours (nothing written); or the write failed. */
export type CatalogWrite = "written" | "foreign" | "failed";

/** The note name per store id of a Stores note: the name its `Prices` link gives, else the store's own (see catalogNames). */
function bases(stores: readonly StoreInfo[]): Map<string, string> {
  const own = catalogNames(stores.map(namedStore));
  return new Map(stores.map((s) => [s.id, linkBase(s.prices) ?? own.get(s.id) ?? s.name]));
}

/**
 * The names a store's note may have, the best first: the one its link gives, the one the naming gives, the store's own. A link that
 * points at nothing (a rename of the note that did not happen, a note moved by hand) does not make the store lose its prices.
 */
function names(store: StoreInfo, stores: readonly StoreInfo[]): string[] {
  const own = catalogNames(stores.map(namedStore)).get(store.id);
  return [...new Set([linkBase(store.prices), own, catalogBaseName(store.name)].filter((n): n is string => !!n))];
}

/** The language a note is written in, from its headings; the device's for a note that shows none. */
const noteLangOf = (text: string, fallback: NoteLang): NoteLang =>
  /^##\s+Angebote\s*$/m.test(text) ? "de" : /^##\s+Offers\s*$/m.test(text) ? "en" : fallback;

export class PriceCatalogs {
  constructor(private host: CatalogHost) {}

  private get vault() {
    return this.host.app.vault;
  }

  private get dir(): string {
    const path = this.host.lists.storesPath();
    return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  }

  /** The folders a note may be in, the one of the note language first. */
  private folders(): string[] {
    const lang = this.host.noteLang();
    return [FOLDER_NAMES[lang], FOLDER_NAMES[lang === "de" ? "en" : "de"]].map((n) =>
      this.dir ? `${this.dir}/${n}` : n,
    );
  }

  /** The folder to write into: one that exists (either language), else the note language's. */
  private writeFolder(): string {
    const [first, second] = this.folders();
    return findFolder(this.vault, first) !== null ? first : findFolder(this.vault, second) !== null ? second : first;
  }

  /** The note of a store, if it exists under one of its names (any of the two folders). */
  private fileOf(store: StoreInfo, stores: readonly StoreInfo[]): TFile | null {
    for (const base of names(store, stores))
      for (const f of this.folders()) {
        const file = findFile(this.vault, `${f}/${base}.md`);
        if (file) return file;
      }
    return null;
  }

  /** Is the path a note in the prices folder (for change events)? */
  isCatalogPath(path: string): boolean {
    return (
      path.toLowerCase().endsWith(".md") &&
      this.folders().some((f) => path.toLowerCase().startsWith(`${f.toLowerCase()}/`))
    );
  }

  /** The text of the prices note of every store of the Stores note that has one (store id to text); a missing note is no entry. */
  async readTexts(storesText: string): Promise<Record<string, string>> {
    await this.host.lists.settle();
    const stores = parseStoresNote(storesText).stores;
    const out: Record<string, string> = {};
    for (const s of stores) {
      const file = this.fileOf(s, stores);
      if (file) out[s.id] = await this.vault.cachedRead(file);
    }
    return out;
  }

  /**
   * Writes the note of a store: `build` gets the text that is in the note now ("" for none) and returns the catalog to write, so what the
   * rewrite keeps is decided on the very text it replaces. A note that is not ours is not touched.
   */
  async update(storesText: string, storeId: string, build: (before: string) => PriceCatalog): Promise<CatalogWrite> {
    await this.host.lists.settle();
    const stores = parseStoresNote(storesText).stores;
    const store = stores.find((s) => s.id === storeId);
    if (!store) return "failed";
    // The note that is there, whatever its name; a new one gets the name its link or the naming gives.
    const found = this.fileOf(store, stores);
    const base = bases(stores).get(store.id) ?? store.name;
    const path = found ? found.path : normalizePath(`${this.writeFolder()}/${base}.md`);
    let refused = false;
    try {
      await changeNote(this.vault, path, (before) => {
        if (before.trim() && !isCatalogText(before)) {
          refused = true;
          return before;
        }
        return formatCatalog(build(before), store.name, noteLangOf(before, this.host.noteLang()));
      });
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return "failed";
    }
    return refused ? "foreign" : "written";
  }

  /**
   * The Stores page renamed a store: its note gets the new name (`renameFile`, so links follow). Nothing happens when the store has no
   * note or when the name stays. When the note cannot be renamed (the new name is taken by another note, or the rename fails) the user is
   * told and the name of the note that stays is returned, so the caller puts the `- Prices:` link back to it.
   */
  async follow(before: string, after: string, storeId: string, newId: string): Promise<string | undefined> {
    const olds = parseStoresNote(before).stores;
    const old = olds.find((s) => s.id === storeId);
    const now = parseStoresNote(after).stores;
    const fresh = now.find((s) => s.id === newId);
    if (!old || !fresh) return undefined;
    const from = this.fileOf(old, olds);
    const to = bases(now).get(fresh.id) ?? fresh.name;
    if (!from || from.basename === to) return undefined;
    try {
      // A note without the marker is the user's: never renamed, and the link stays as it is.
      if (!isCatalogText(await this.vault.cachedRead(from))) return undefined;
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return from.basename;
    }
    const path = normalizePath(`${from.parent?.path ?? this.writeFolder()}/${to}.md`);
    // A change of case only is the same note (the vault finds names without regard to case): nothing to rename, nothing taken.
    if (from.basename.toLowerCase() === to.toLowerCase()) return undefined;
    if (pathTaken(this.vault, path)) {
      new Notice(tr("pricesNoteTaken", { name: to }));
      return from.basename;
    }
    try {
      await this.host.app.fileManager.renameFile(from, path);
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
      return from.basename;
    }
    return undefined;
  }

  /** The Stores page removed a store: its note goes to the trash the user has set. A note that is not ours stays. */
  async trash(before: string, storeId: string): Promise<void> {
    const stores = parseStoresNote(before).stores;
    const store = stores.find((s) => s.id === storeId);
    const file = store && this.fileOf(store, stores);
    if (!file) return;
    try {
      if (isCatalogText(await this.vault.cachedRead(file))) await this.host.app.fileManager.trashFile(file);
    } catch (e) {
      new Notice(tr("storesFailed", { error: errorText(e) }));
    }
  }
}
