// The plugin's own notes besides recipes: the shopping list (issue #7) and the weekly meal plan (issue #11).
// Both are plain Markdown notes at the top of the vault unless the settings name another path; the plugin
// creates them when needed and otherwise only changes the lines src/shopping.ts and src/mealPlan.ts describe.
import { Notice, type TFile } from "obsidian";
import { NOTE_WORDS } from "./noteFormat";
import { addToList, readStores } from "./shopping";
import type { ShoppingEdit } from "./shoppingEdit";
import { itemsOfAdds, type RecipeAdd, type RecipeLike } from "./listRecipes";
import { ListFiles } from "./listFiles";
import { ListRecords, addWithRecords, editWithRecords } from "./listRecords";
import { addDays, addToPlan, entryLine, planIcs, plannedFrom, readPlan, shortDate } from "./mealPlan";
import { applyPlanEdit, type PlanEdit } from "./planEdit";
import { isRecipeFile } from "./folder";
import { planServings } from "./planServings";
import { parseRecipe, todayIso } from "./parse";
import { tr } from "./i18n";
import { errorText } from "./failedText";
import { changeNote, findFile } from "./vaultNames";

export class ListNotes extends ListFiles {
  private get app() {
    return this.plugin.app;
  }

  private words() {
    return NOTE_WORDS[this.plugin.noteLang()];
  }

  /** Changes a note with `change`, creating it (and its folder) from an empty text if missing; returns the new text. */
  private change(path: string, change: (text: string) => string): Promise<string> {
    return changeNote(this.app.vault, path, change);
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
      await this.change(
        this.shoppingListPath(),
        (text) => text || addToList("", [], this.words().shoppingList, stores, this.plugin.noteLang()),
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
      await this.change(this.mealPlanPath(), (t) => t || `# ${this.words().mealPlan}\n`);
    });
  }

  /** Every note of the recipe folder, parsed (no images): for the check of old lines against all titles. */
  private async vaultRecipes(): Promise<RecipeLike[]> {
    const out: RecipeLike[] = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (this.isListNote(f.path) || !isRecipeFile(f.path, this.plugin.resolvedFolder())) continue;
      try {
        out.push(
          parseRecipe(f.path, await this.app.vault.cachedRead(f), f.stat.mtime, this.plugin.noteFormat().fields),
        );
      } catch {
        /* a note that cannot be read has no title to check against */
      }
    }
    return out;
  }

  /**
   * Puts the ingredients of the recipes planned for `start` and the next six days on the shopping list.
   * `recipes`: the recipes known (the command passes none: the recipe folder is read then).
   */
  async planToShoppingList(start = todayIso(), recipes?: readonly RecipeLike[]) {
    await this.settle();
    const file = findFile(this.app.vault, this.mealPlanPath());
    const entries = file ? plannedFrom(readPlan(await this.app.vault.cachedRead(file)), start) : [];
    const adds: RecipeAdd[] = [];
    let planned = 0;
    for (const e of entries) {
      const dest: TFile | null = this.app.metadataCache.getFirstLinkpathDest(e.target, this.mealPlanPath());
      if (!dest || dest.extension !== "md") continue;
      const r = parseRecipe(dest.path, await this.app.vault.cachedRead(dest), 0, this.plugin.noteFormat().fields);
      const factor = planServings({ count: e.servings, unit: e.unit }, r.servings).factor;
      adds.push({ recipe: r, factor, skipped: [] });
      planned++;
    }
    if (!planned) {
      new Notice(tr("planEmptyRange", { from: shortDate(start), to: shortDate(addDays(start, 6)) }));
      return;
    }
    await this.addToShoppingList(adds, recipes ?? (await this.vaultRecipes()));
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
