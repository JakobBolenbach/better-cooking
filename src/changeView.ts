// What the dialogs for a fresh reading show (issue #176): "Fetch again", the review of an improvement proposal (ADR 0007)
// and feedback (#120). The summary of the changes, a readable before and after of each part, and the choice per part.
// Pure functions without Obsidian; the dialog is src/ui/changeList.tsx.
import { parseRecipe } from "./parse";
import { recipeNote } from "./recipeNote";
import { tr, type Key } from "./i18n";
import { timeShort } from "./timeShort";
import { processorName } from "./processor";
import { PARTS, type Part } from "./fingerprint";
import { isEditablePart, type Change, type ChangePart } from "./refetch";
import type { NoteFormat } from "./noteFormat";
import type { SchemaRecipe } from "./schemaorg";
import type { IngredientGroup, Recipe } from "./types";

/** Name of each part of a change in the lists of the dialog. */
export const PART_KEY: Record<ChangePart, Key> = {
  title: "refetchPartTitle",
  description: "refetchPartDescription",
  yield: "refetchPartYield",
  times: "refetchPartTimes",
  ingredients: "refetchPartIngredients",
  steps: "refetchPartSteps",
  tips: "refetchPartTips",
  image: "refetchPartImage",
  state: "refetchPartState",
  timeline: "refetchPartTimeline",
};

// ------------------------------------------------------------------ Summary

/** The name of a part in the summary: lists with a new count say it ("Steps 7 → 10"), the rest only their name. */
const summaryName = (c: Change): string => {
  if (c.part === "image") return tr("reviewPartImage");
  if (c.part === "timeline") return tr("reviewPartTimeline");
  const name = tr(PART_KEY[c.part]);
  return c.from !== undefined && c.to !== undefined && c.from !== c.to ? `${name} ${c.from} → ${c.to}` : name;
};

/** The parts the summary names: the recipe's own parts, the cover and the timeline; the import state is no part of it. */
export const summaryParts = (changes: readonly Change[]): string[] =>
  changes.filter((c) => c.part !== "state").map(summaryName);

/**
 * One sentence on top of the dialog: who changed what ("Claude hat verbessert: Beschreibung, Zeiten, Schritte 7 → 10.").
 * Without any part but the import state it says that the text of the recipe stays.
 */
export function summaryText(p: {
  changes: readonly Change[];
  via: "page" | "ai" | "proposal";
  feedback?: unknown;
  processor?: "claude" | "github";
}): string {
  const parts = summaryParts(p.changes);
  if (!parts.length) return p.changes.length ? tr("reviewOnlyState") : "";
  const list = parts.join(", ");
  if (p.via === "proposal")
    return p.processor
      ? tr("reviewSummaryBy", { name: processorName(p.processor), parts: list })
      : tr("reviewSummaryImprove", { parts: list });
  return tr(p.feedback ? "reviewSummaryFeedback" : "reviewSummaryRead", { parts: list });
}

// ------------------------------------------------------------------ Readable parts

/** A part of a recipe as the dialog shows it: no Markdown source, no internal format. */
export type PartView =
  | { kind: "text"; text: string }
  | { kind: "ingredients"; groups: IngredientGroup[] }
  | { kind: "steps"; steps: { title?: string; text: string }[] }
  | { kind: "tips"; items: string[] };

/** "Aktiv 55 Min. · Gesamt 6 Std. 45 Min.": the times like the key facts line, without the internal "55|405". */
export const timesText = (r: Pick<Recipe, "timeActive" | "timeTotal">): string =>
  [
    r.timeActive && `${tr("reviewActive")} ${timeShort(r.timeActive)}`,
    r.timeTotal && `${tr("reviewTotal")} ${timeShort(r.timeTotal)}`,
  ]
    .filter(Boolean)
    .join(" · ");

const text = (t: string | undefined): PartView | undefined =>
  t?.trim() ? { kind: "text", text: t.trim() } : undefined;

/** One part of a recipe; undefined if the recipe has nothing there. */
export function partView(part: Part, r: Recipe): PartView | undefined {
  switch (part) {
    case "title":
      return text(r.title);
    case "description":
      return text(r.description);
    case "yield":
      return text(r.result);
    case "times":
      return text(timesText(r));
    case "ingredients": {
      const groups = r.ingredients.filter((g) => g.ingredients.length);
      return groups.length ? { kind: "ingredients", groups } : undefined;
    }
    case "steps":
      return r.steps.length
        ? { kind: "steps", steps: r.steps.map((s) => ({ title: s.title, text: s.text })) }
        : undefined;
    case "tips":
      return r.tips.length ? { kind: "tips", items: r.tips } : undefined;
  }
}

/** The note's part before and after; `undefined`: empty. */
export interface PartCompare {
  before?: PartView;
  after?: PartView;
}

/** Before and after of every changed recipe part (the cover, the import state and the timeline have none). */
export function compareParts(
  before: Recipe,
  after: Recipe,
  changes: readonly Change[],
): Partial<Record<Part, PartCompare>> {
  const out: Partial<Record<Part, PartCompare>> = {};
  for (const c of changes)
    if (isEditablePart(c.part)) out[c.part] = { before: partView(c.part, before), after: partView(c.part, after) };
  return out;
}

/** `compareParts` with the reading's recipe written as a note first, so the same normalising as the merge applies. */
export function compareTexts(
  before: Recipe,
  fresh: SchemaRecipe,
  changes: readonly Change[],
  format: NoteFormat,
  today: string,
): Partial<Record<Part, PartCompare>> {
  const after = parseRecipe("", recipeNote(fresh, { today, format }), 0, format.fields);
  return compareParts(before, after, changes);
}

// ------------------------------------------------------------------ The choice per part

/** What the choice needs of a preview. */
export interface Choosable {
  changes: readonly Change[];
  /** Parts edited by hand since the import (all parts if nothing says which: `unknown`). */
  edited: readonly Part[];
  /** No fingerprint this version can read: nothing says what the user edited, so all parts are chosen by default. */
  unknown?: boolean;
}

/** The parts of the recipe that differ; only these can be chosen. */
export const choosableParts = (p: Pick<Choosable, "changes">): Part[] =>
  PARTS.filter((part) => p.changes.some((c) => c.part === part));

/** A part edited by hand that the user can see is theirs: only with a readable fingerprint. */
export const isMine = (p: Choosable, part: Part): boolean => !p.unknown && p.edited.includes(part);

/** The default: every changed part except those known to be edited by hand. */
export const defaultChosen = (p: Choosable): Part[] => choosableParts(p).filter((part) => !isMine(p, part));

/**
 * The two lists `planRefetch` takes: `replace` (chosen parts that count as edited by hand, they are replaced anyway) and
 * `skip` (changed parts that are not chosen, they stay as they are).
 */
export function choiceCall(p: Choosable, chosen: readonly Part[]): { replace: Part[]; skip: Part[] } {
  const all = choosableParts(p);
  return {
    replace: all.filter((part) => chosen.includes(part) && p.edited.includes(part)),
    skip: all.filter((part) => !chosen.includes(part)),
  };
}

/** Nothing would be written: every change is a recipe part and none is chosen. */
export const nothingChosen = (changes: readonly Change[], chosen: readonly Part[]): boolean =>
  changes.length > 0 && changes.every((c) => isEditablePart(c.part) && !chosen.includes(c.part));
