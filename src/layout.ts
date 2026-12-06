// Which layout a device uses (ADR 0015): the old places of today, or the new tree under `Better Cooking/`. The layout is derived from the
// vault and never written to data.json. Pure functions without Obsidian, tested in tests/layout.test.ts; the facts are collected by
// src/layoutState.ts.
import { nameKey } from "./folder";
import { defaultMatches, type ListKind } from "./listNoteResolve";
import { FOLDER_NAMES } from "./priceFolder";
import type { NoteLang } from "./noteFormat";

export type Layout = "old" | "tree";

/** The parent folder of the new tree and the recipe folder inside it. */
export const TREE_FOLDER = "Better Cooking";
export const RECIPES_FOLDER = "Recipes";
/** The folder of personal data inside the tree (the cards note; the receipts of ADR 0014 later), per note language. */
export const PRIVATE_FOLDER: Record<NoteLang, string> = { en: "Private", de: "Privat" };

/** The facts the decision needs (see `decideLayout`). */
export interface LayoutFacts {
  /** The folder `Better Cooking/` exists. */
  treeExists: boolean;
  /** This device is a new install that the vault has not decided yet (the device-local memory). */
  newInstall: boolean;
  /** At least one note lies at an old default place of a key left at default. */
  oldEvidence: boolean;
}

/** The two rules of ADR 0015 point 3: a candidate exists: old; else the tree if `Better Cooking/` exists or the device is a new install, else old. */
export function decideLayout(f: LayoutFacts): Layout {
  if (f.oldEvidence) return "old";
  return f.treeExists || f.newInstall ? "tree" : "old";
}

/** What `oldEvidence` looks at: the top of the vault and the settings of this device. */
export interface EvidenceInput {
  /** `folderAuto` is true: only then the top-level `Recipes/` is a candidate place. */
  folderAuto: boolean;
  /** Per list key: the setting is empty (left at default). An explicit path names a place that is no evidence for either side. */
  keyAtDefault: Record<ListKind, boolean>;
  /** Names of the notes at the top of the vault. */
  topNotes: string[];
  /** The top-level `Recipes/` holds a note. */
  recipesHaveNote: boolean;
  /** The top-level `Prices/` or `Preise/` holds a note. */
  pricesHaveNote: boolean;
  /** Entries of a top-level note with a default name; undefined: not read yet, which counts as present. */
  entriesOf: (kind: ListKind, name: string) => number | undefined;
  /** A note with the receipt marker lies in the top-level receipts folder (ADR 0014; no marker exists before it is implemented, so false). */
  receiptsMarked: boolean;
}

const KINDS = ["shoppingList", "mealPlan", "storesNote", "cardsNote"] as const satisfies readonly ListKind[];

/** A candidate of one of the four places (a) to (d) exists? Nothing below `Better Cooking/` is ever asked. */
export function oldEvidence(i: EvidenceInput): boolean {
  if (i.folderAuto && i.recipesHaveNote) return true;
  const listDefault = i.keyAtDefault.shoppingList;
  if (listDefault && i.keyAtDefault.storesNote && i.pricesHaveNote) return true;
  if (i.receiptsMarked) return true;
  return KINDS.some((kind) => {
    // The Stores and cards notes lie next to the shopping list in the old layout: only while that key is at default is the top the place.
    if (!i.keyAtDefault[kind] || ((kind === "storesNote" || kind === "cardsNote") && !listDefault)) return false;
    return defaultMatches(i.topNotes, kind).some((name) => {
      const n = i.entriesOf(kind, name);
      return n === undefined || n > 0;
    });
  });
}

/** Does a vault event at `path` (and `old`, for a rename) change what `oldEvidence` or the folder fallback sees? Cheap: path tests only. */
export function affectsLayout(path: string, kind: "modify" | "other", old?: string): boolean {
  return [path, old].some((p) => p !== undefined && touches(p, kind));
}

const CANDIDATE_FOLDERS = new Set(
  [RECIPES_FOLDER, ...Object.values(FOLDER_NAMES), ...Object.values(PRIVATE_FOLDER)].map(nameKey),
);

function touches(path: string, kind: "modify" | "other"): boolean {
  const parts = path.split("/");
  const first = nameKey(parts[0]);
  // A change of a note's text matters only where entries are counted: a default-named list note at the top.
  if (kind === "modify") return parts.length === 1 && KINDS.some((k) => defaultMatches([parts[0]], k).length > 0);
  if (parts.length === 1) {
    return (
      CANDIDATE_FOLDERS.has(first) ||
      first === nameKey(TREE_FOLDER) ||
      KINDS.some((k) => defaultMatches([parts[0]], k).length > 0)
    );
  }
  // Below a top-level candidate folder (or the tree's own recipe folder, for the folder fallback).
  if (CANDIDATE_FOLDERS.has(first)) return true;
  return first === nameKey(TREE_FOLDER) && nameKey(parts[1]) === nameKey(RECIPES_FOLDER);
}

/** What the recipe folder is while `folderAuto` is true: the layout's place, or the other layout's folder when only that one holds notes. Never pinned. */
export function automaticRecipeFolder(layout: Layout, layoutHasNotes: boolean, otherHasNotes: boolean): "old" | "tree" {
  return !layoutHasNotes && otherHasNotes ? (layout === "tree" ? "old" : "tree") : layout;
}

export const recipeFolderOf = (layout: Layout): string =>
  layout === "tree" ? `${TREE_FOLDER}/${RECIPES_FOLDER}` : RECIPES_FOLDER;
