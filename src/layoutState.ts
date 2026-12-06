// The layout of this device (ADR 0015), worked out from the vault and cached until a vault event that can change it, or a settings
// change that touches a path key or `folderAuto`, makes the next look work it out again. Nothing is written to data.json. The decision is
// src/layout.ts; this file collects the facts from the file list (no metadata cache) and keeps the device-local memory of a new install.
import { TFile, type App, type TFolder } from "obsidian";
import { findFolder } from "./vaultNames";
import type { Settings } from "./settings";
import type { LocalStore } from "./localStore";
import type { ListKind } from "./listNoteResolve";
import { FOLDER_NAMES } from "./priceFolder";
import {
  TREE_FOLDER,
  affectsLayout,
  automaticRecipeFolder,
  decideLayout,
  oldEvidence,
  recipeFolderOf,
  type Layout,
} from "./layout";

export interface LayoutHost {
  app: App;
  settings: () => Settings;
  /** Entries of a counted list note (src/listFiles.ts); undefined while it is not read yet. */
  entries: (path: string) => number | undefined;
  /** The memory of "a new install the vault has not decided yet", on this device only (not in data.json). */
  memory?: () => LocalStore | undefined;
  /** The layout turned from the tree to the old places while the plugin runs (the notice that offers the move command). */
  flipped?: () => void;
  /** What is known of the receipt notes at the top level (ADR 0014; marked ones and ones not read yet, which count as marked). */
  receipts?: () => { marked: boolean; unread: boolean };
}

const isMd = (f: unknown): f is TFile => f instanceof TFile && f.extension.toLowerCase() === "md";
const isFolder = (f: unknown): f is TFolder => !!f && typeof f === "object" && "children" in f;

export class LayoutState {
  private cache: { key: string; layout: Layout; folder: string } | null = null;
  /** How often the facts were collected (a test reads it: a burst of events gives one recalculation). */
  collected = 0;
  /** The layout of the last look, to see a turn at run time. */
  private last: Layout | null = null;

  constructor(private host: LayoutHost) {}

  /** Before layout ready the vault may not be listed yet: the old places, nothing cached, no memory ended. */
  private ready(): boolean {
    return this.host.app.workspace?.layoutReady !== false;
  }

  /** A vault event: worked out again at the next look if it touches a candidate place. */
  event(kind: "modify" | "other", path: string, old?: string): boolean {
    const hit = affectsLayout(path, kind, old);
    if (hit) this.cache = null;
    return hit;
  }

  invalidate() {
    this.cache = null;
  }

  private hasNote(path: string): boolean {
    const vault = this.host.app.vault;
    const real = findFolder(vault, path);
    if (real === null) return false;
    const walk = (f: TFolder | null): boolean => !!f && f.children.some((c) => isMd(c) || (isFolder(c) && walk(c)));
    return walk(real ? vault.getFolderByPath(real) : vault.getRoot());
  }

  /** The tree holds a note anywhere (the notice that offers the move command). */
  treeHasNotes(): boolean {
    return this.hasNote(TREE_FOLDER);
  }

  private work(): { layout: Layout; folder: string } {
    const s = this.host.settings();
    const vault = this.host.app.vault;
    this.collected++;
    const topNotes = vault
      .getRoot()
      .children.filter(isMd)
      .map((f) => f.name);
    let unread = false;
    const entriesOf = (_kind: ListKind, name: string) => {
      const n = this.host.entries(name);
      if (n === undefined) unread = true;
      return n;
    };
    const receipts = this.host.receipts?.() ?? { marked: false, unread: false };
    if (receipts.unread) unread = true;
    const keyAtDefault = {
      shoppingList: !s.shoppingList.trim(),
      mealPlan: !s.mealPlan.trim(),
      storesNote: !s.storesNote.trim(),
      cardsNote: !s.cardsNote.trim(),
    };
    const evidence = oldEvidence({
      folderAuto: s.folderAuto,
      keyAtDefault,
      topNotes,
      recipesHaveNote: this.hasNote("Recipes"),
      pricesHaveNote: Object.values(FOLDER_NAMES).some((n) => this.hasNote(n)),
      entriesOf,
      receiptsMarked: receipts.marked || receipts.unread,
    });
    const treeExists = findFolder(vault, TREE_FOLDER) !== null;
    const memory = !!this.host.memory?.()?.load();
    const layout = decideLayout({ treeExists, newInstall: memory, oldEvidence: evidence });
    // The memory ends once the vault has decided: the tree exists, or old notes were read (a note not read yet is not a decision).
    if (memory && (treeExists || (evidence && !unread))) this.host.memory?.()?.save(null);
    const other: Layout = layout === "tree" ? "old" : "tree";
    const which = automaticRecipeFolder(
      layout,
      this.hasNote(recipeFolderOf(layout)),
      this.hasNote(recipeFolderOf(other)),
    );
    return { layout, folder: recipeFolderOf(which) };
  }

  private get(): { layout: Layout; folder: string } {
    if (!this.ready()) return { layout: "old", folder: recipeFolderOf("old") };
    const s = this.host.settings();
    const key = [s.folderAuto, s.folder, s.shoppingList, s.mealPlan, s.storesNote, s.cardsNote, s.receiptsFolder].join(
      "\n",
    );
    if (this.cache?.key !== key) {
      this.cache = { key, ...this.work() };
      // Told after the look, not inside it: the listener looks at the layout itself.
      if (this.last === "tree" && this.cache.layout === "old") queueMicrotask(() => this.host.flipped?.());
      this.last = this.cache.layout;
    }
    return this.cache;
  }

  current(): Layout {
    return this.get().layout;
  }

  /** The recipe folder: the stored path when `folderAuto` is false (explicit, "" is the top level), else the layout's place. */
  recipeFolder(): string {
    const s = this.host.settings();
    return s.folderAuto ? this.get().folder : s.folder;
  }

  /** The place `folderAuto` would give, whatever the setting is (the placeholder of the settings row, the setup's offer). */
  automaticFolder(): string {
    return this.get().folder;
  }
}
