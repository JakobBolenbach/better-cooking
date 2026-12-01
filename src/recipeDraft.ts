// The draft of the recipe editor (issue #131, part 2 of #118), pure and without Obsidian: what the editor starts with
// (read from the note like the page reads it), the one form in which drafts are compared and written, and the
// entries filled in when the first own list is saved (ADR 0009). What changed, the checks and the saving are in
// src/recipeEdit.ts. Tested in tests/recipeEdit.test.ts.
import { FIELD_PRESETS, readField, type NoteFormat } from "./noteFormat";
import { parseRecipe, readFrontmatter } from "./parse";
import { cleanItem, cleanTitle, oneLine } from "./lineEscape";
import { guessedItems, isExplicit, joinItems, splitItems } from "./stepIngredients";
import type { Recipe } from "./types";

export interface RecipeDraft {
  title: string;
  result?: string;
  /** The number of servings the note keeps in its own field (it drives the servings control). */
  servings?: number;
  /** The note has such a field (even an empty one): the editor shows it. */
  servingsField?: boolean;
  timeActive?: number;
  timeTotal?: number;
  category?: string;
  /** The category field of the note is a YAML list (an own name such as `tags`): shown, never changed. */
  categoryList?: string[];
  ingredients: { title?: string; items: string[] }[];
  /** `ingredients`: the items of the step's ingredient line, one text separated by commas (ADR 0009). */
  steps: { title?: string; text: string; ingredients?: string }[];
  tips: string[];
  /** The note had ingredients lines under its steps (also only "none"): the recipe is explicit as a whole (ADR 0009). */
  stepLists?: boolean;
}

/** A typed number: empty is none, a plain number is itself, anything else is NaN (the checks say so). */
export function typedNumber(s: string): number | undefined {
  const t = s.trim().replace(",", ".");
  return t === "" ? undefined : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** The category field of a note if it is a non-empty YAML list. */
export function categoryListOf(text: string, fields: NoteFormat["fields"]): string[] | undefined {
  const v = readField(readFrontmatter(text).fm, fields, "category");
  return Array.isArray(v) && v.length ? v : undefined;
}

/** The servings field of a note (`servings`, `portionen`): whether it has one, and its number if it is one. */
function servingsOf(text: string, fields: NoteFormat["fields"]): { has: boolean; n?: number } {
  const fm = readFrontmatter(text).fm;
  const v = readField(fm, fields, "servings");
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  const has = [fields.servings, FIELD_PRESETS.de.servings, FIELD_PRESETS.en.servings].some((k) => k in fm);
  return { has, n: Number.isFinite(n) && n > 0 ? n : undefined };
}

/** The draft of a recipe as the page shows it (what the editor starts with). */
export function draftOf(
  r: Recipe,
  extra: { categoryList?: string[]; servings?: { has: boolean; n?: number } } = {},
): RecipeDraft {
  return {
    title: r.title,
    result: r.result,
    ...(extra.servings?.has ? { servingsField: true, servings: extra.servings.n } : {}),
    timeActive: r.timeActive,
    timeTotal: r.timeTotal,
    category: r.category,
    ...(extra.categoryList ? { categoryList: extra.categoryList } : {}),
    ingredients: r.ingredients.map((g) => ({ title: g.title, items: g.ingredients })),
    steps: r.steps.map((s) => ({
      title: s.title,
      text: s.text.trim(),
      ...(s.ingredients?.length ? { ingredients: joinItems(s.ingredients.map((x) => x.text)) } : {}),
    })),
    tips: r.tips,
    ...(isExplicit(r.steps) ? { stepLists: true } : {}),
  };
}

/**
 * The draft of the note text, read like the page reads it. `path` gives the title of a note without a `# ` line (its
 * file name), which then stays unwritten unless the user changes the title.
 */
export const draftOfText = (text: string, fields: NoteFormat["fields"], path = ""): RecipeDraft =>
  draftOf(parseRecipe(path, text, 0, fields), {
    categoryList: categoryListOf(text, fields),
    servings: servingsOf(text, fields),
  });

const orNone = (s: string) => s || undefined;
/** Zero is no time; a number that is not valid stays, so the check can name it instead of it being dropped. */
const minutes = (n: number | undefined) => (n === 0 ? undefined : n);

/** Lines of a text field, one entry per line: no empty lines, a typed list marker or checkbox taken off. */
export const linesOf = (text: string): string[] => text.split(/\r?\n/).map(cleanItem).filter(Boolean);

/**
 * Entries as they are compared and written, for the base and the draft alike (so a freshly opened editor never differs
 * from itself): one line each, trimmed, a typed marker or checkbox off, nothing empty, no group without ingredients.
 */
export function normalizeDraft(d: RecipeDraft): RecipeDraft {
  return {
    title: oneLine(d.title),
    result: orNone(oneLine(d.result)),
    ...(d.servingsField ? { servingsField: true, servings: d.servings } : {}),
    timeActive: minutes(d.timeActive),
    timeTotal: minutes(d.timeTotal),
    category: orNone(oneLine(d.category)),
    ...(d.categoryList ? { categoryList: d.categoryList } : {}),
    ingredients: d.ingredients
      .map((g) => ({ title: orNone(cleanTitle(g.title ?? "")), items: g.items.map(cleanItem).filter(Boolean) }))
      .filter((g) => g.items.length),
    steps: d.steps
      .map((s) => ({
        title: orNone(cleanTitle(s.title ?? "")),
        text: oneLine(s.text),
        ...(orNone(joinItems(splitItems(s.ingredients ?? "")))
          ? { ingredients: joinItems(splitItems(s.ingredients ?? "")) }
          : {}),
      }))
      .filter((s) => s.title || s.text),
    tips: d.tips.map(cleanItem).filter(Boolean),
  };
}

/**
 * The draft as it is saved. The first own entry in a note that had no ingredients lines makes the recipe explicit as a
 * whole (ADR 0009), so the steps without an entry get what was guessed for them (as names) and nothing turns empty.
 * Computed when saving, not while typing: an entry typed and deleted again changes nothing.
 */
export function fillGuessedLists(draft: RecipeDraft, base: RecipeDraft): RecipeDraft {
  if (base.stepLists || !draft.steps.some((x) => (x.ingredients ?? "").trim())) return draft;
  const guess = guessedItems(
    draft.steps,
    draft.ingredients.map((g) => ({
      title: g.title?.trim() || undefined,
      ingredients: g.items.map(cleanItem).filter(Boolean),
    })),
  );
  return {
    ...draft,
    steps: draft.steps.map((x, i) =>
      (x.ingredients ?? "").trim() ? x : { ...x, ingredients: joinItems(guess[i] ?? []) },
    ),
  };
}
