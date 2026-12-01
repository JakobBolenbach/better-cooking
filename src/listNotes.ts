// The plugin's own notes besides recipes: the shopping list (issue #7) and the weekly meal plan (issue #11).
// Both are plain Markdown notes at the top of the vault unless the settings name another path; the plugin
// creates them when needed and otherwise only changes the lines src/shopping.ts and src/mealPlan.ts describe.
import { Notice, TFile, normalizePath } from "obsidian";
import type BetterCookingPlugin from "./main";
import { NOTE_WORDS } from "./noteFormat";
import type { Settings } from "./settings";
import {
  countListEntries,
  defaultMatches,
  pinConflict,
  resolveListNote,
  withExtension,
  type ListFile,
  type ListKind,
  type ListNoteChoice,
} from "./listNoteResolve";
import { addToList, readStores } from "./shopping";
import type { ShoppingEdit } from "./shoppingEdit";
import { itemsOfAdds, type RecipeAdd, type RecipeLike } from "./listRecipes";
import { ListRecords, addWithRecords, editWithRecords } from "./listRecords";
import { addDays, addToPlan, entryLine, planIcs, plannedFrom, readPlan, shortDate } from "./mealPlan";
import { applyPlanEdit, type PlanEdit } from "./planEdit";
import { planServings } from "./planServings";
import { parseRecipe, todayIso } from "./parse";
import { tr } from "./i18n";
import { errorText } from "./failedText";
import { joinPath, nameKey } from "./folder";
import { ensureFolder, findFile } from "./vaultNames";

/** The plugin's own notes besides recipes (the cards note is not a list, but is found and kept the same way). */
const LIST_KINDS = ["shoppingList", "mealPlan", "cards"] as const;

export class ListNotes {
  constructor(private plugin: BetterCookingPlugin) {}

  private get app() {
    return this.plugin.app;
  }

  private words() {
    return NOTE_WORDS[this.plugin.noteLang()];
  }

  /** Entries counted for a candidate, with the change time they were counted at (a changed note is counted again). */
  private counted = new Map<string, { mtime: number; entries: number }>();
  /** The provisional choice while two notes have entries (kept for the session, `pinConflict`). */
  private pinned: Partial<Record<ListKind, string>> = {};
  /** The file each list note used last, to follow a rename of an automatically chosen file. */
  private lastUsed: Partial<Record<ListKind, string>> = {};

  /**
   * The notes with a default name of either language at the top of the vault; entries only as far as counted. The cards note
   * is only taken from a note that has cards (number or type lines), because "Kundenkarten" may be an unrelated note.
   */
  private foundDefaults(kind: ListKind): ListFile[] {
    const all = this.defaultNamed(kind);
    return kind === "cards" ? all.filter((f) => (f.entries ?? 0) > 0) : all;
  }

  private defaultNamed(kind: ListKind): ListFile[] {
    const files = this.app.vault
      .getRoot()
      .children.filter((f): f is TFile => f instanceof TFile && f.extension.toLowerCase() === "md");
    return defaultMatches(
      files.map((f) => f.path),
      kind,
    ).map((path) => {
      const mtime = this.app.vault.getFileByPath(path)!.stat.mtime;
      const c = this.counted.get(path);
      return { path, mtime, ...(c?.mtime === mtime ? { entries: c.entries } : {}) };
    });
  }

  /**
   * Counts the entries of the (at most two) notes that compete for a list, by reading them; only when there is a
   * competition and the user set no path. Cheap otherwise, and a note is counted again only after it changed.
   */
  async settle(): Promise<void> {
    for (const kind of LIST_KINDS) {
      if (this.plugin.settings[kind].trim()) continue;
      const named = this.defaultNamed(kind);
      for (const f of kind === "cards" || named.length > 1 ? named : []) {
        if (f.entries !== undefined) continue;
        const file = this.app.vault.getFileByPath(f.path);
        if (!file) continue;
        try {
          const entries = countListEntries(kind, await this.app.vault.cachedRead(file));
          this.counted.set(f.path, { mtime: file.stat.mtime, entries });
        } catch {
          // Not readable now: stays uncounted (not 0), the one of the note language is used.
        }
      }
    }
  }

  /** Which file a list note uses now and whether two notes compete for it (see `resolveListNote`, `pinConflict`). */
  choice(kind: ListKind): ListNoteChoice {
    const own = this.plugin.settings[kind].trim();
    const found = own ? [] : this.foundDefaults(kind);
    const { choice, pin } = pinConflict(resolveListNote(own, kind, this.plugin.noteLang(), found), this.pinned[kind]);
    this.pinned[kind] = pin;
    const path = normalizePath(choice.path);
    if (!own) this.lastUsed[kind] = path;
    return { ...choice, path };
  }

  /** Shopping list note: the setting, otherwise the existing default note, otherwise the default of the note language. */
  shoppingListPath(): string {
    return this.choice("shoppingList").path;
  }

  /** Meal plan note: the setting, otherwise the existing default note, otherwise the default of the note language. */
  mealPlanPath(): string {
    return this.choice("mealPlan").path;
  }

  /** A note chosen automatically that the user renames: the new path is stored (the user's choice from now on). */
  follow(old: string, now: string) {
    const fresh: Partial<Settings> = {};
    for (const kind of LIST_KINDS) {
      const own = this.plugin.settings[kind].trim();
      const was = own ? normalizePath(withExtension(own)) : this.lastUsed[kind];
      if (was !== undefined && nameKey(was) === nameKey(old) && this.wasUsed(was, old)) fresh[kind] = now;
    }
    if (Object.keys(fresh).length) void this.plugin.save(fresh);
  }

  /**
   * Was the renamed file `old` the one the stored path `was` pointed to? Yes if it is that exact path or nothing is
   * left under it; otherwise only if the file that is left is one the lookup would have taken after `old`.
   */
  private wasUsed(was: string, old: string): boolean {
    const left = findFile(this.app.vault, was);
    return old === was || !left || (left.path !== was && left.path > old);
  }

  /** Not recipes, even inside the recipe folder. */
  isListNote(path: string): boolean {
    return LIST_KINDS.some((kind) => {
      const own = this.plugin.settings[kind].trim();
      if (own) return nameKey(path) === nameKey(normalizePath(withExtension(own)));
      return defaultMatches([path], kind).length > 0 && !path.includes("/");
    });
  }

  /** Changes a note with `change`, creating it (and its folder) from an empty text if missing; returns the new text. */
  async change(path: string, change: (text: string) => string): Promise<string> {
    const file = findFile(this.app.vault, path);
    if (file) return this.app.vault.process(file, change);
    const cut = path.lastIndexOf("/");
    const dir = cut < 0 ? "" : await ensureFolder(this.app.vault, path.slice(0, cut));
    const real = normalizePath(joinPath(dir, path.slice(cut + 1)));
    const text = change("");
    try {
      await this.app.vault.create(real, text);
    } catch (e) {
      // Two calls at once (a double tap) or a note the index has just learned about: it is there now and is changed
      // instead. Assumed: Obsidian checks for an existing file before it writes, so a failed `create` wrote nothing.
      const now = findFile(this.app.vault, real);
      if (!now) throw e;
      return this.app.vault.process(now, change);
    }
    return text;
  }

  private async open(path: string, create: () => Promise<void>) {
    if (!findFile(this.app.vault, path)) await create();
    const file = findFile(this.app.vault, path);
    if (file) await this.app.workspace.getLeaf("tab").openFile(file);
  }

  /** How recipes were added to the lists, for the amount per recipe (#68). */
  readonly records = new ListRecords({
    get: () => this.plugin.settings.listRecipes,
    save: (listRecipes) => this.plugin.save({ listRecipes }),
    exists: (path) => !!findFile(this.app.vault, path),
    now: () => Date.now(),
  });

  /** At start, once the notes are known: records of notes that are gone and of lists long out of use. Never from what a list says. */
  async cleanRecords() {
    await this.settle();
    await this.records.prune();
    await this.records.expire(this.shoppingListPath());
  }

  /** What was remembered about adds follows a recipe or list note that is renamed and goes with one that is deleted. */
  followRecords() {
    this.plugin.registerEvent(this.app.vault.on("rename", (f, old) => void this.records.move(old, f.path)));
    this.plugin.registerEvent(this.app.vault.on("delete", (f) => void this.records.move(f.path)));
  }

  /**
   * Adds recipes to the shopping list; reports how many ingredients in a notice. The records are worked out in the
   * same step as the text (`addWithRecords`) and saved once the list is written; a failure there is only logged.
   * `recipes`: the recipes known, to check lines the added recipes share with others.
   */
  async addToShoppingList(adds: RecipeAdd[], recipes?: readonly RecipeLike[]) {
    await this.settle();
    const path = this.shoppingListPath();
    let records = this.plugin.settings.listRecipes;
    try {
      const stores = readStores(this.plugin.settings.stores);
      await this.change(path, (text) => {
        const r = addWithRecords(text, adds, {
          heading: this.words().shoppingList,
          stores,
          lang: this.plugin.noteLang(),
          all: this.plugin.settings.listRecipes,
          list: path,
          now: Date.now(),
          recipes,
        });
        records = r.records;
        return r.text;
      });
    } catch (e) {
      new Notice(tr("shoppingFailed", { error: errorText(e) }));
      return;
    }
    await this.records
      .commit(records)
      .catch(() => console.debug("Better Cooking: the amounts per recipe were not saved"));
    this.shoppingNotice(itemsOfAdds(adds).length);
  }

  /** "n ingredients on the shopping list" with a button to the page of the view, not to the note. */
  private shoppingNotice(n: number) {
    const notice = new Notice("", 8000);
    notice.messageEl.createSpan({ text: `${tr("shoppingAdded", { n })} ` });
    const go = notice.messageEl.createEl("button", { text: tr("shoppingGoTo") });
    go.addEventListener("click", () => {
      notice.hide();
      void this.plugin.open({ page: "shopping" });
    });
  }

  /** Text of the shopping list note for the page; empty without a note. */
  async readShoppingText(): Promise<string> {
    await this.settle();
    const file = findFile(this.app.vault, this.shoppingListPath());
    return file ? this.app.vault.cachedRead(file) : "";
  }

  /** One change of the shopping list page; the new text of the note and whether it changed (undefined if it failed). */
  async editShoppingList(edit: ShoppingEdit): Promise<{ text: string; changed: boolean } | undefined> {
    await this.settle();
    const path = this.shoppingListPath();
    // Only adding creates the note; every other change needs the note to exist.
    if (edit.kind !== "add" && !findFile(this.app.vault, path)) return { text: "", changed: false };
    try {
      const stores = readStores(this.plugin.settings.stores);
      let changed = false;
      let records = this.plugin.settings.listRecipes;
      const text = await this.change(path, (before) => {
        const r = editWithRecords(before, edit, {
          heading: this.words().shoppingList,
          stores,
          lang: this.plugin.noteLang(),
          all: this.plugin.settings.listRecipes,
          list: path,
        });
        changed = r.text !== before;
        records = r.records;
        return r.text;
      });
      // Only the text the plugin has just written itself is a reason to drop records.
      if (changed) await this.records.commit(records).catch(() => console.debug("Better Cooking: records not saved"));
      return { text, changed };
    } catch (e) {
      new Notice(tr("shoppingFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /** Removes done items from the shopping list, e.g. after shopping (the same edit as on the page). */
  async clearShoppingList() {
    const done = await this.editShoppingList({ kind: "clearDone" });
    if (done?.changed) new Notice(tr("shoppingCleared"));
  }

  async openShoppingList() {
    await this.settle();
    // Only creates the note (with its title), without the "n ingredients" notice of adding.
    return this.open(this.shoppingListPath(), async () => {
      const stores = readStores(this.plugin.settings.stores);
      await this.change(this.shoppingListPath(), (text) =>
        addToList(text, [], this.words().shoppingList, stores, this.plugin.noteLang()),
      );
    });
  }

  /** Plans a recipe note on a day, with the servings shown if the recipe has a number of servings. */
  async addToMealPlan(
    recipePath: string,
    title: string,
    date: string,
    servings?: { count: number; unit: string },
    /** From the meal plan page, which shows the entry itself: the notice leaves out the file. */
    onPage = false,
  ) {
    await this.settle();
    const path = this.mealPlanPath();
    const target = recipePath.replace(/^.*\//, "").replace(/\.md$/i, "");
    const line = entryLine(target, servings?.count, servings?.unit || undefined, this.plugin.noteLang());
    try {
      await this.change(path, (text) => addToPlan(text, date, line, this.words().mealPlan, this.plugin.noteLang()));
      new Notice(onPage ? tr("planAddedShort", { title }) : tr("planAdded", { title, file: path }));
    } catch (e) {
      new Notice(tr("planFailed", { error: errorText(e) }));
    }
  }

  /** Text of the meal plan note for the page; empty without a note. */
  async readPlanText(): Promise<string> {
    await this.settle();
    const file = findFile(this.app.vault, this.mealPlanPath());
    return file ? this.app.vault.cachedRead(file) : "";
  }

  /** One change of the meal plan page; the new text of the note and whether it changed (undefined if it failed). */
  async editMealPlan(edit: PlanEdit): Promise<{ text: string; changed: boolean } | undefined> {
    await this.settle();
    const path = this.mealPlanPath();
    if (!findFile(this.app.vault, path)) return { text: "", changed: false };
    try {
      let changed = false;
      const text = await this.change(path, (before) => {
        const after = applyPlanEdit(before, edit, this.words().mealPlan, this.plugin.noteLang());
        changed = after !== before;
        return after;
      });
      return { text, changed };
    } catch (e) {
      new Notice(tr("planFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  async openMealPlan() {
    await this.settle();
    return this.open(this.mealPlanPath(), async () => {
      await this.change(this.mealPlanPath(), () => `# ${this.words().mealPlan}\n`);
    });
  }

  /** Puts the ingredients of the recipes planned for `start` and the next six days on the shopping list. */
  async planToShoppingList(start = todayIso()) {
    await this.settle();
    const file = findFile(this.app.vault, this.mealPlanPath());
    const entries = file ? plannedFrom(readPlan(await this.app.vault.cachedRead(file)), start) : [];
    const adds: RecipeAdd[] = [];
    let recipes = 0;
    for (const e of entries) {
      const dest: TFile | null = this.app.metadataCache.getFirstLinkpathDest(e.target, this.mealPlanPath());
      if (!dest || dest.extension !== "md") continue;
      const r = parseRecipe(dest.path, await this.app.vault.cachedRead(dest), 0, this.plugin.noteFormat().fields);
      const factor = planServings({ count: e.servings, unit: e.unit }, r.servings).factor;
      adds.push({ recipe: r, factor, skipped: [] });
      recipes++;
    }
    if (!recipes) {
      new Notice(tr("planEmptyRange", { from: shortDate(start), to: shortDate(addDays(start, 6)) }));
      return;
    }
    await this.addToShoppingList(adds);
  }

  /** Writes the plan as a calendar file next to the plan note (for an optional calendar import). */
  async exportMealPlan() {
    await this.settle();
    const file = findFile(this.app.vault, this.mealPlanPath());
    if (!file) {
      new Notice(tr("planEmpty"));
      return;
    }
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d+Z$/, "Z");
    const ics = planIcs(readPlan(await this.app.vault.cachedRead(file)), stamp);
    const path = file.path.replace(/\.md$/i, ".ics");
    try {
      await this.change(path, () => ics);
      new Notice(tr("planExported", { file: path }));
    } catch (e) {
      new Notice(tr("planFailed", { error: errorText(e) }));
    }
  }
}
