// Which file each plugin note uses (issue #76, ADR 0012): the shopping list, the meal plan, the Stores note and the cards note. Nothing is stored for
// this: the choice is made again at every access from the files that exist (`resolveListNote`), see src/listNoteResolve.ts. Where the
// default notes lie depends on the layout of the device (ADR 0015, src/layout.ts): the old places (the top of the vault; the Stores and cards
// notes next to the place the shopping list SETTING names, never next to where a list was found) or the tree under `Better Cooking/`. The
// layout's place is looked at first, then the other layout's; a note found at the other place is used where it lies and never pinned.
// A default-named file that is a recipe (type field `rezept`/`recipe`) is not adopted; a default-named file at an old place is the cards
// note only if it has cards (`countCards`), in `Privat/` of the tree any one is. `ListNotes` (src/listNotes.ts) builds the note operations on this.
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
import { LayoutState } from "./layoutState";
import { ReceiptMarkers } from "./receiptMarkers";
import { autoPlaces, evidenceFolders } from "./receiptPlaces";
import { PRIVATE_FOLDER, TREE_FOLDER, type Layout } from "./layout";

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
  /** Which receipt notes carry the marker (ADR 0014); the layout evidence reads it. */
  readonly receipts = new ReceiptMarkers(this.plugin.app.vault, () => this.layout.invalidate());
  /** The layout of this device and the recipe folder it gives (ADR 0015). */
  readonly layout = new LayoutState({
    app: this.plugin.app,
    settings: () => this.plugin.settings,
    entries: (path) => this.entriesAt(path),
    // Read at the time of use: the plugin sets it in onload.
    memory: () => this.plugin.newInstallMemory,
    flipped: () => this.plugin.layoutFlipped(),
    receipts: () => this.receipts.state(this.evidence()),
  });

  /** The folders whose marked notes are evidence for the old layout: none while `receiptsFolder` is set (ADR 0015 point 3 (d): a place the user named proves nothing). */
  private evidence(): string[] {
    return this.plugin.settings.receiptsFolder.trim() ? [] : evidenceFolders();
  }

  /** Registers the vault events that decide the layout and the resolved paths (ADR 0015 point 4). */
  watchVault() {
    const vault = this.plugin.app.vault;
    this.plugin.registerEvent(vault.on("create", (f) => this.vaultEvent("other", f.path)));
    this.plugin.registerEvent(vault.on("delete", (f) => this.vaultEvent("other", f.path)));
    this.plugin.registerEvent(vault.on("rename", (f, old) => this.vaultEvent("other", f.path, old)));
    this.plugin.registerEvent(vault.on("modify", (f) => this.vaultEvent("modify", f.path)));
  }

  /** A vault event: worked out again if it touches a place the layout depends on, and the resolved paths are dropped. */
  vaultEvent(kind: "modify" | "other", path: string, old?: string) {
    // A change of a note's text only matters where entries are counted; created, deleted and renamed files always drop the resolved paths.
    const hit = this.layout.event(kind, path, old);
    // A receipt note at the top level that changed or went: its head is read again (src/receiptMarkers.ts).
    for (const p of [path, old]) if (p !== undefined && this.receipts.inEvidence(p)) this.receipts.forget(p);
    const receipt = this.evidence().length > 0 && this.receipts.inEvidence(path);
    if (receipt) this.layout.invalidate();
    if (hit || kind === "other") this.forget();
    // A changed list note or receipt note at the top is unread until it is read again, and an unread note counts as old evidence: read it now, so the window is short.
    if ((hit && kind === "modify") || receipt) void this.settle().catch(() => undefined);
  }

  /** The recipe folder for a write: the notes the layout depends on are read first (ADR 0015 point 4), so a write never lands in a layout that a note not read yet would have changed. */
  async recipeFolderForWrite(): Promise<string> {
    await this.settle();
    return this.layout.recipeFolder();
  }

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
    // Only the old layout puts these notes next to the list; in the tree their places do not depend on it and nothing is pinned.
    if (!("shoppingList" in fresh) || this.layout.current() !== "old") return fresh;
    // Only a move to another folder takes the default place away.
    const to = (fresh.shoppingList ?? "").trim();
    const newDir = to ? normalizePath(withExtension(to)).replace(/\/?[^/]*$/, "") : "";
    if (nameKey(newDir) === nameKey(this.besideDir())) return fresh;
    const vault = this.plugin.app.vault;
    let out = fresh;
    for (const kind of BESIDE) {
      if (kind in fresh || s[kind].trim()) continue;
      const path = [this.lastUsed[kind], this.peek(kind)].find((p) => p !== undefined && findFile(vault, p));
      // A cards note that was found (not made by the plugin, which pins its own) is pinned only if it has cards: the name alone proves nothing.
      // A note at the tree's place (the fallback) is read where it lies and never pinned.
      if (path && this.atOldPlace(kind, path) && (kind !== "cardsNote" || this.hasEntries(path)))
        out = { ...out, [kind]: path };
    }
    return this.pinReceiptsBeside(out);
  }

  /**
   * The receipts folder beside the earlier list (ADR 0015 point 7, owner decision of 09.12.2026) is pinned in the same save when marked receipts lie
   * there, so they stay read after the user moved the list setting: an explicit change by the user, like the Stores and cards notes. The top place
   * is read in any case and never pinned.
   */
  private pinReceiptsBeside(fresh: Partial<Settings>): Partial<Settings> {
    const dir = this.besideDir();
    if (!dir || "receiptsFolder" in fresh || this.plugin.settings.receiptsFolder.trim()) return fresh;
    const place = autoPlaces("old", this.plugin.noteLang(), dir).find((p) => this.receipts.holds(p));
    return place ? { ...fresh, receiptsFolder: place } : fresh;
  }

  /** Was the note counted at its present change time, and does it have entries? */
  private hasEntries(path: string): boolean {
    const c = this.counted.get(path);
    return !!c && c.entries > 0 && c.mtime === findFile(this.plugin.app.vault, path)?.stat.mtime;
  }

  /** The folder of the old layout where the Stores and cards notes lie: next to the shopping list's SETTING (never to where a list was found). */
  besideDir(): string {
    const own = this.plugin.settings.shoppingList.trim();
    return own ? normalizePath(withExtension(own)).replace(/\/?[^/]*$/, "") : "";
  }

  /** The folders a kind's default notes may lie in at a layout's place, the one a new note goes to first. */
  private placeDirs(kind: ListKind, layout: Layout): string[] {
    if (layout === "old") return [isBeside(kind) ? this.besideDir() : ""];
    if (kind !== "cardsNote") return [TREE_FOLDER];
    const lang = this.plugin.noteLang();
    const names = [PRIVATE_FOLDER[lang], PRIVATE_FOLDER[lang === "de" ? "en" : "de"]].map((n) => `${TREE_FOLDER}/${n}`);
    const vault = this.plugin.app.vault;
    return [
      ...names.filter((n) => findFolder(vault, n) !== null),
      ...names.filter((n) => findFolder(vault, n) === null),
    ];
  }

  /** The two places of a kind, the current layout's first. */
  private places(kind: ListKind): { layout: Layout; dirs: string[] }[] {
    const now = this.layout.current();
    return [now, now === "old" ? "tree" : "old"].map((layout) => ({
      layout: layout as Layout,
      dirs: this.placeDirs(kind, layout as Layout),
    }));
  }

  /** The folder a new note of a kind is created in: the layout's place (for the cards note the `Privat/` folder that exists, else the note language's). */
  private dirOf(kind: ListKind): string {
    return this.places(kind)[0].dirs[0];
  }

  private atOldPlace(kind: ListKind, path: string): boolean {
    const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    return this.placeDirs(kind, "old").some((d) => nameKey(d) === nameKey(dir));
  }

  /** May the path of a note be written into the settings? Only a note at its old place, in the old layout (ADR 0015 point 7). */
  pinnable(kind: ListKind, path: string): boolean {
    return this.layout.current() === "old" && this.atOldPlace(kind, path);
  }

  /** Entries of a note counted at its present change time; undefined if not counted (yet). */
  entriesAt(path: string): number | undefined {
    const c = this.counted.get(path);
    return c && c.mtime === findFile(this.plugin.app.vault, path)?.stat.mtime ? c.entries : undefined;
  }

  private isRecipe(file: TFile): boolean {
    const fm = this.plugin.app.metadataCache?.getFileCache(file)?.frontmatter;
    if (!fm) return false;
    const keys = new Set(["typ", "type", this.plugin.noteFormat().fields.type]);
    return [...keys].some((k) => ["rezept", "recipe"].includes(String(fm[k] ?? "").toLowerCase()));
  }

  /** The default-named notes of either language directly in the folders `dirs`; entries only as far as counted. */
  private defaultsIn(kind: ListKind, dirs: string[], needCards: boolean): ListFile[] {
    const vault = this.plugin.app.vault;
    return dirs.flatMap((dir) => {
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
        .filter((f) => !needCards || f.entries === undefined || f.entries > 0);
    });
  }

  /**
   * The notes with a default name that count for a kind, the layout's place first. The shopping list and the meal plan: the notes of both
   * places (they compete by entries, `resolveListNote`). The Stores and cards notes: those of the first place that holds one (the other
   * layout's place is the fallback). A cards note at an old place needs a card; in `Privat/` of the tree an empty one is the plugin's.
   */
  private foundDefaults(kind: ListKind): ListFile[] {
    const lists = !isBeside(kind);
    const found: ListFile[] = [];
    for (const p of this.places(kind)) {
      found.push(...this.defaultsIn(kind, p.dirs, kind === "cardsNote" && p.layout === "old"));
      if (!lists && found.length) break;
    }
    return found;
  }

  /**
   * Counts the entries of the (at most two) notes that compete for a note, by reading them; only when there is a competition and the
   * user set no path. Cheap otherwise, and a note is counted again only after it changed.
   */
  async settle(): Promise<void> {
    await this.receipts.settle(this.evidence());
    for (const kind of KINDS) {
      if (this.own(kind)) continue;
      // The cards note is counted also when it is alone: a default name proves nothing, the cards do. The notes at the top of the vault
      // are counted too: they are evidence for the old layout only with entries (ADR 0015 point 4).
      const found = this.foundDefaults(kind);
      const top = this.defaultsIn(kind, [""], false);
      for (const f of kind === "cardsNote" || found.length > 1
        ? [...found, ...top.filter((t) => !found.some((x) => x.path === t.path))]
        : top) {
        if (f.entries !== undefined) continue;
        const file = this.plugin.app.vault.getFileByPath(f.path);
        if (!file) continue;
        try {
          const entries = countListEntries(kind, await this.plugin.app.vault.cachedRead(file));
          this.counted.set(f.path, { mtime: file.stat.mtime, entries });
          // A counted note can change the layout (an empty list is no evidence), so the layout is looked at again too.
          this.layout.invalidate();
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
    const key = `${kind}|${s.storesNote}|${s.cardsNote}|${s.shoppingList}|${s.mealPlan}|${this.plugin.noteLang()}|${this.layout.current()}`;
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
      // The lists lie at the places of either layout; the Stores and cards notes where the lookup finds them.
      if (isBeside(kind)) return nameKey(this.peek(kind)) === nameKey(path);
      const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      return !own && this.places(kind).some((p) => p.dirs.some((d) => nameKey(d) === nameKey(dir)));
    });
  }
}
