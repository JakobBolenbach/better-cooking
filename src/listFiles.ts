// Which file each plugin note uses (issue #76, ADR 0012): the shopping list, the meal plan, the Stores note and the cards note. Nothing is stored for
// this: the choice is made again at every access from the files that exist (`resolveListNote`), see src/listNoteResolve.ts. The Stores
// note and the cards note lie next to the shopping list by default, and a default-named file that is a recipe (type field
// `rezept`/`recipe`) is not adopted; a default-named file is the cards note only if it has cards (`countCards`). `ListNotes` (src/listNotes.ts) builds the note operations on this.
import { TFile, normalizePath, type TFolder } from "obsidian";
import type BetterCookingPlugin from "./main";
import { joinPath, nameKey } from "./folder";
import type { Settings } from "./settings";
import {
  countListEntries,
  defaultListPath,
  defaultMatches,
  pinConflict,
  resolveListNote,
  withExtension,
  type ListFile,
  type ListKind,
  type ListNoteChoice,
} from "./listNoteResolve";
import { findFile, findFolder, freeNoteName } from "./vaultNames";
import { NOTE_WORDS, type NoteLang } from "./noteFormat";

const KINDS = ["shoppingList", "mealPlan", "storesNote", "cardsNote"] as const satisfies readonly ListKind[];
/** The notes that lie next to the shopping list by default and have a name of their own (a recipe may hold the default). */
const BESIDE = ["storesNote", "cardsNote"] as const satisfies readonly ListKind[];
const isBeside = (kind: ListKind): boolean => (BESIDE as readonly string[]).includes(kind);

export class ListFiles {
  constructor(protected plugin: BetterCookingPlugin) {}

  /** Entries counted for a candidate, with the change time they were counted at (a changed note is counted again). */
  private counted = new Map<string, { mtime: number; entries: number }>();
  /** The provisional choice while two notes have entries (kept for the session, `pinConflict`). */
  private pinned: Partial<Record<ListKind, string>> = {};
  /** The file each list note used last, to follow a rename of an automatically chosen file. */
  private lastUsed: Partial<Record<ListKind, string>> = {};
  /** Paths resolved by `peek`, dropped when a note is created, renamed or deleted or a setting changed (`forget`). */
  private peeked = new Map<string, string>();

  /** A note was created, renamed or deleted: resolved paths are worked out again. */
  forget() {
    this.peeked.clear();
  }

  /** Metadata of a note changed (its frontmatter may have arrived): a default-named note may now be, or no longer be, a recipe. */
  metadataChanged(path: string) {
    const base = path.slice(path.lastIndexOf("/") + 1);
    if (BESIDE.some((kind) => defaultMatches([base], kind).length)) this.forget();
  }

  /**
   * A change of the shopping list's path moves the default place of an automatically chosen Stores or cards note: if it exists, its
   * current path is pinned in the same save, so the note does not seem to vanish.
   */
  pinBeside(fresh: Partial<Settings>): Partial<Settings> {
    const s = this.plugin.settings;
    if (!("shoppingList" in fresh)) return fresh;
    // Only a move to another folder takes the default place away.
    const to = (fresh.shoppingList ?? "").trim();
    const newDir = to ? normalizePath(withExtension(to)).replace(/\/?[^/]*$/, "") : "";
    if (nameKey(newDir) === nameKey(this.dirOf("storesNote"))) return fresh;
    const vault = this.plugin.app.vault;
    let out = fresh;
    for (const kind of BESIDE) {
      if (kind in fresh || s[kind].trim()) continue;
      const path = [this.lastUsed[kind], this.peek(kind)].find((p) => p !== undefined && findFile(vault, p));
      // A cards note that was found (not made by the plugin, which pins its own) is pinned only if it has cards: the name alone proves nothing.
      if (path && (kind !== "cardsNote" || this.hasEntries(path))) out = { ...out, [kind]: path };
    }
    return out;
  }

  /** Was the note counted at its present change time, and does it have entries? */
  private hasEntries(path: string): boolean {
    const c = this.counted.get(path);
    return !!c && c.entries > 0 && c.mtime === findFile(this.plugin.app.vault, path)?.stat.mtime;
  }

  /** The folder a kind's default notes are looked for in: the top of the vault; the Stores note: next to the shopping list. */
  private dirOf(kind: ListKind): string {
    if (!isBeside(kind)) return "";
    const list = this.compute("shoppingList").choice.path;
    return list.includes("/") ? list.slice(0, list.lastIndexOf("/")) : "";
  }

  private isRecipe(file: TFile): boolean {
    const fm = this.plugin.app.metadataCache?.getFileCache(file)?.frontmatter;
    if (!fm) return false;
    const keys = new Set(["typ", "type", this.plugin.noteFormat().fields.type]);
    return [...keys].some((k) => ["rezept", "recipe"].includes(String(fm[k] ?? "").toLowerCase()));
  }

  /** The notes with a default name of either language in the kind's folder; entries only as far as counted. */
  private foundDefaults(kind: ListKind): ListFile[] {
    const dir = this.dirOf(kind);
    const vault = this.plugin.app.vault;
    const folder: TFolder | null = dir ? vault.getFolderByPath(findFolder(vault, dir) ?? dir) : vault.getRoot();
    const files = (folder?.children ?? []).filter(
      (f): f is TFile => f instanceof TFile && f.extension.toLowerCase() === "md",
    );
    const names = new Set(
      defaultMatches(
        files.map((f) => f.name),
        kind,
      ),
    );
    return files
      .filter((f) => names.has(f.name) && (!isBeside(kind) || !this.isRecipe(f)))
      .map((f) => {
        const c = this.counted.get(f.path);
        return { path: f.path, mtime: f.stat.mtime, ...(c?.mtime === f.stat.mtime ? { entries: c.entries } : {}) };
      })
      .filter((f) => kind !== "cardsNote" || f.entries === undefined || f.entries > 0);
  }

  /**
   * Counts the entries of the (at most two) notes that compete for a note, by reading them; only when there is a competition and the
   * user set no path. Cheap otherwise, and a note is counted again only after it changed.
   */
  async settle(): Promise<void> {
    for (const kind of KINDS) {
      if (this.own(kind)) continue;
      // The cards note is counted also when it is alone: a default name proves nothing, the cards do.
      for (const f of kind === "cardsNote" || this.foundDefaults(kind).length > 1 ? this.foundDefaults(kind) : []) {
        if (f.entries !== undefined) continue;
        const file = this.plugin.app.vault.getFileByPath(f.path);
        if (!file) continue;
        try {
          const entries = countListEntries(kind, await this.plugin.app.vault.cachedRead(file));
          this.counted.set(f.path, { mtime: file.stat.mtime, entries });
          this.forget();
        } catch {
          // Not readable now: stays uncounted (not 0), the one of the note language is used.
        }
      }
    }
  }

  /** The path the user set; for the Stores and cards notes not one that another note uses (then it is automatic). */
  private own(kind: ListKind): string {
    const own = this.plugin.settings[kind].trim();
    if (!own || !isBeside(kind)) return own;
    const key = nameKey(normalizePath(withExtension(own)));
    const others: ListKind[] =
      kind === "cardsNote" ? ["shoppingList", "mealPlan", "storesNote"] : ["shoppingList", "mealPlan"];
    const taken = others.some((k) => nameKey(this.compute(k).choice.path) === key);
    return taken ? "" : own;
  }

  private compute(kind: ListKind): { choice: ListNoteChoice; pin?: string; own: string } {
    const own = this.own(kind);
    const found = own ? [] : this.foundDefaults(kind);
    const r = pinConflict(resolveListNote(own, kind, this.plugin.noteLang(), found), this.pinned[kind]);
    const dir = this.dirOf(kind);
    const fresh = !own && !found.length;
    const path = normalizePath(fresh ? this.fresh(kind, dir, r.choice.path) : r.choice.path);
    return { choice: { ...r.choice, path }, pin: r.pin, own };
  }

  /**
   * The path of a note that does not exist yet: the default name of the note language in its folder. The Stores and cards notes never take a name
   * that a file we did not adopt holds (a recipe called "Stores", a note called "Kundenkarten" without cards): then the other language's
   * default name, else a free name.
   */
  private fresh(kind: ListKind, dir: string, wanted: string): string {
    if (!isBeside(kind)) return joinPath(dir, wanted);
    const vault = this.plugin.app.vault;
    const lang = this.plugin.noteLang();
    const names = [lang, lang === "de" ? "en" : "de"].map((l) => defaultListPath(l as NoteLang, kind));
    const free = names.find((n) => !findFile(vault, joinPath(dir, n)));
    return free ? joinPath(dir, free) : joinPath(dir, `${freeNoteName(vault, dir, NOTE_WORDS[lang][kind])}.md`);
  }

  /** Which file a note uses now and whether two notes compete for it (see `resolveListNote`, `pinConflict`). */
  choice(kind: ListKind): ListNoteChoice {
    const { choice, pin, own } = this.compute(kind);
    this.pinned[kind] = pin;
    if (!own) this.lastUsed[kind] = choice.path;
    return choice;
  }

  /** The path a note uses now, without remembering anything (a question, not a use); kept until `forget`. */
  peek(kind: ListKind): string {
    const s = this.plugin.settings;
    const key = `${kind}|${s.storesNote}|${s.cardsNote}|${s.shoppingList}|${s.mealPlan}|${this.plugin.noteLang()}`;
    let path = this.peeked.get(key);
    if (path === undefined) {
      path = this.compute(kind).choice.path;
      this.peeked.set(key, path);
    }
    return path;
  }

  /** Shopping list note: the setting, otherwise the existing default note, otherwise the default of the note language. */
  shoppingListPath(): string {
    return this.choice("shoppingList").path;
  }

  /** Meal plan note: the setting, otherwise the existing default note, otherwise the default of the note language. */
  mealPlanPath(): string {
    return this.choice("mealPlan").path;
  }

  /** The Stores note, found like the lists but next to the shopping list. */
  storesPath(): string {
    return this.choice("storesNote").path;
  }

  /** The cards note, found like the Stores note. */
  cardsPath(): string {
    return this.choice("cardsNote").path;
  }

  /** A note chosen automatically that the user renames: the new path is stored (the user's choice from now on). */
  follow(old: string, now: string) {
    const fresh: Partial<Settings> = {};
    for (const kind of KINDS) {
      const own = this.plugin.settings[kind].trim();
      const was = own ? normalizePath(withExtension(own)) : this.lastUsed[kind];
      if (was !== undefined && nameKey(was) === nameKey(old) && this.wasUsed(was, old)) fresh[kind] = now;
    }
    if (Object.keys(fresh).length) void this.plugin.save(fresh);
  }

  /**
   * Was the renamed file `old` the one the stored path `was` pointed to? Yes if it is that exact path or nothing is left under it;
   * otherwise only if the file that is left is one the lookup would have taken after `old`.
   */
  private wasUsed(was: string, old: string): boolean {
    const left = findFile(this.plugin.app.vault, was);
    return old === was || !left || (left.path !== was && left.path > old);
  }

  /** Not recipes, even inside the recipe folder. The question is cheap: a name that is no default and no set path never looks up a file. */
  isListNote(path: string): boolean {
    const base = path.slice(path.lastIndexOf("/") + 1);
    return KINDS.some((kind) => {
      const own = this.plugin.settings[kind].trim();
      if (own && nameKey(path) === nameKey(normalizePath(withExtension(own)))) return true;
      if (defaultMatches([base], kind).length === 0) return false;
      // The lists are looked for at the top of the vault only; the Stores and cards notes next to the shopping list.
      return isBeside(kind) ? nameKey(this.peek(kind)) === nameKey(path) : !path.includes("/") && !own;
    });
  }
}
