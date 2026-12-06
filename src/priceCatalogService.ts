// The fetched-prices notes in the vault (issue #238, ADR 0012, Storage and D1): one note per chain, `Preise/<Chain display name>.md` (`Prices/` in an
// English note), reading them for the plan and the fetch, and writing one (always through `changeNote`, one `vault.process` that sees the text it
// replaces). The notes live in the subfolder next to the Stores note; which one is decided by the folder that exists, else the note language. A
// chain's note is found by its name only: no link, no market id in the name, no renaming or trashing that follows a store. The plugin never
// overwrites a note that is not its own (no marker in the front matter), and never writes over a note per store of the beta (marker, no
// `format: chain`) before the migration ran (src/migrateService.ts). A thin layer over src/priceCatalog.ts and src/chainNotes.ts. Tested in
// tests/priceCatalogService.test.ts.

import { Notice, normalizePath, TFile, type App } from "obsidian";
import { CHAINS } from "./chains";
import type { ChainSource } from "./chains/types";
import { chainNoteBase, noteKind, type OldNote } from "./chainNotes";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import type { ListFiles } from "./listFiles";
import type { NoteLang } from "./noteFormat";
import { mergeRegions, type RegionEntry } from "./chainRegions";
import { parseCatalog, type PriceCatalog } from "./priceCatalog";
import { FOLDER_NAMES } from "./priceFolder";
import { formatCatalog } from "./priceCatalogWrite";
import { changeNote, findFile, findFolder } from "./vaultNames";

export interface CatalogHost {
  app: App;
  noteLang: () => NoteLang;
  lists: Pick<ListFiles, "settle" | "storesPath">;
}

/** What `update` did: written; the note there is not ours or is a note per store of the beta (nothing written); or the write failed. */
export type CatalogWrite = "written" | "foreign" | "old" | "failed";

/** The language a note is written in, from its headings; the device's for a note that shows none. */
export const noteLangOf = (text: string, fallback: NoteLang): NoteLang =>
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

  /** The prices folder that is there (either language), next to the Stores note; null if there is none (the move command, ADR 0015). */
  existingFolder(): string | null {
    return this.folders().find((f) => findFolder(this.vault, f) !== null) ?? null;
  }

  /** The note of a chain, if it exists (either folder). */
  fileOf(chain: { name: string }): TFile | null {
    for (const f of this.folders()) {
      const file = findFile(this.vault, `${f}/${chainNoteBase(chain)}.md`);
      if (file) return file;
    }
    return null;
  }

  /** The path of the chain's note: the file that is there, else where a new one is written. */
  pathOf(chain: { name: string }): string {
    return this.fileOf(chain)?.path ?? normalizePath(`${this.writeFolder()}/${chainNoteBase(chain)}.md`);
  }

  /** Is the path a note in the prices folder (for change events)? */
  isCatalogPath(path: string): boolean {
    return (
      path.toLowerCase().endsWith(".md") &&
      this.folders().some((f) => path.toLowerCase().startsWith(`${f.toLowerCase()}/`))
    );
  }

  /** The text of the note of every chain that has one (chain id to text, whatever the note is: the reader decides); a missing note is no entry. */
  async readTexts(): Promise<Record<string, string>> {
    await this.host.lists.settle();
    const out: Record<string, string> = {};
    for (const chain of CHAINS) {
      const file = this.fileOf(chain);
      if (file) out[chain.id] = await this.vault.cachedRead(file);
    }
    return out;
  }

  /** The markdown notes directly in the prices folders (either language). */
  private notes(): TFile[] {
    const out: TFile[] = [];
    for (const f of this.folders()) {
      const real = findFolder(this.vault, f);
      const folder = real === null ? null : real === "" ? this.vault.getRoot() : this.vault.getFolderByPath(real);
      for (const c of folder?.children ?? []) if (c instanceof TFile && c.extension === "md") out.push(c);
    }
    return out;
  }

  /** The notes per store of the beta in the prices folders: marker, no `format: chain`, whatever their names (D15). */
  async readOld(): Promise<OldNote[]> {
    await this.host.lists.settle();
    const out: OldNote[] = [];
    for (const file of this.notes()) {
      const text = await this.vault.cachedRead(file);
      if (noteKind(text) === "old") out.push({ path: file.path, text });
    }
    return out;
  }

  /** The catalog without the `migrated-left` entries whose file is gone (D15: an entry is removed when its note is gone), also when the user deleted it by hand. */
  private withoutGone(catalog: PriceCatalog): PriceCatalog {
    const left = catalog.header.migratedLeft;
    if (!left?.length) return catalog;
    const here = left.filter((p) => findFile(this.vault, p));
    if (here.length === left.length) return catalog;
    const header = { ...catalog.header };
    if (here.length) header.migratedLeft = here;
    else delete header.migratedLeft;
    return { ...catalog, header };
  }

  /**
   * Remembers the region of a market in the chain's note (`regions:`), so that a stop found by "Find stores" has its region when the prices are fetched.
   * A note that is not readable, not ours, or a note per store of the beta is left as it is; the result says so and the caller tells the user (the table has no region column).
   */
  async rememberRegion(chain: ChainSource, entry: RegionEntry): Promise<CatalogWrite> {
    return this.rememberRegions(chain, [entry], true);
  }

  /**
   * The same for several markets in one write (the stores a radius search found, #402). A search never creates a note: it adds to a note that is
   * there (a chain whose prices were fetched), as an empty note would read as "offers only" on the plan. `create` is for "Find stores".
   */
  async rememberRegions(chain: ChainSource, entries: readonly RegionEntry[], create = false): Promise<CatalogWrite> {
    if (!create && !findFile(this.vault, this.pathOf(chain))) return "written"; // nothing to add to: no note, no folder is made
    let damaged = false;
    const done = await this.update(
      chain,
      (before) => {
        if (!create && !before.trim()) return undefined;
        const read = before.trim() ? parseCatalog(before) : undefined;
        if (read && !read.ok) {
          damaged = true;
          return undefined;
        }
        const base: PriceCatalog = read?.ok
          ? read.catalog
          : { header: { chain: chain.id, format: "chain", sources: [], misses: [] }, offers: [], regular: [] };
        const fresh = entries.filter((entry) => {
          const known = base.header.regions?.find((r) => r.id === entry.id);
          return !(known && known.region === entry.region && known.nextRegion === entry.nextRegion);
        });
        if (!fresh.length) return undefined;
        return {
          ...base,
          header: { ...base.header, format: "chain", regions: mergeRegions(base.header.regions ?? [], fresh) },
        };
      },
      false,
    );
    return damaged && done === "written" ? "failed" : done;
  }

  /**
   * Writes the note of a chain: `build` gets the text that is in the note now ("" for none) and returns the catalog to write, so what the
   * rewrite keeps is decided on the very text it replaces. A note that is not ours, or a note per store of the beta, is not touched.
   */
  async update(
    chain: ChainSource,
    build: (before: string) => PriceCatalog | undefined,
    notify = true,
  ): Promise<CatalogWrite> {
    await this.host.lists.settle();
    let refused: CatalogWrite | undefined;
    try {
      await changeNote(this.vault, this.pathOf(chain), (before) => {
        const kind = noteKind(before);
        if (kind === "foreign" || kind === "old") {
          refused = kind;
          return before;
        }
        const catalog = build(before);
        if (!catalog) return before;
        return formatCatalog(this.withoutGone(catalog), chain.name, noteLangOf(before, this.host.noteLang()));
      });
    } catch (e) {
      if (notify) new Notice(tr("storesFailed", { error: errorText(e) }));
      return "failed";
    }
    return refused ?? "written";
  }
}
