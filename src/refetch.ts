// "Fetch again" (issue #63): merges a freshly read recipe into an existing note. The imported parts (title,
// description, yield, times, ingredients, steps, tips, cover image, import state) are replaced; status, rating,
// last made, attempts, own notes and sections, extra properties, own header lines and everything unknown stay as they
// were. Pure functions without Obsidian, tested in tests/refetch.test.ts. The Obsidian side (loading, writing,
// backup) lives in src/refetchService.ts.
import { withKeptLines } from "./stepIngredients";
import type { SchemaRecipe } from "./schemaorg";
import { keyFactsLine, recipeNote, yaml } from "./recipeNote";
import { parseRecipe, readFrontmatter } from "./parse";
import { joinNote, noteLangOf, readHead, rawValue, setValue, splitNote, type Section } from "./noteText";
import { FIELD_PRESETS, importValue, keyFor, type FieldId, type ImportState, type NoteFormat } from "./noteFormat";
import { timelineSection } from "./improve";
import { shownImportState, withAssumptionPart } from "./assumptionWrite";
import { assumptionInfo } from "./assumptionState";
import { changesBetween, improveChanges } from "./refetchChanges";
import { detectSource } from "./source";
import type { FeedbackMaterial } from "./feedback";
import type { Key } from "./i18n";
import {
  LIST_PARTS,
  PARTS,
  editedParts,
  importedSection,
  fingerprints,
  formatHash,
  mergedHashes,
  storedField,
  storedHashes,
  type Part,
} from "./fingerprint";
import { isSuggested, readWayFrom, type ReadWay } from "./readWay";
import type { PartCompare } from "./changeView";
import type { Recipe } from "./types";

export type ChangePart =
  | "title"
  | "description"
  | "yield"
  | "times"
  | "ingredients"
  | "steps"
  | "tips"
  | "image"
  /** Only for proposals (ADR 0007): the import state or its reason, and the timeline graphic the note lacks. */
  | "state"
  | "timeline";

/** The parts of a recipe that a hand edit can be found in (ADR 0006); the other change parts have no such edit. */
export const isEditablePart = (p: ChangePart): p is Part => (PARTS as readonly string[]).includes(p);

export interface Change {
  part: ChangePart;
  /** Counts for lists (ingredients, steps, tips): old and new number of entries. */
  from?: number;
  to?: number;
}

/** Result of reading the source again, before anything is written. */
export type Preview =
  | {
      ok: true;
      changes: Change[];
      via: "page" | "ai" | "proposal";
      /** Read again with the user's feedback (#120): what the own AI read. */
      feedback?: FeedbackMaterial;
      edited: Part[];
      /** The note has no fingerprint this version can read: nothing says what the user edited (#176). */
      unknown?: boolean;
      /** Proposals: the processor that wrote it, for the summary. */
      processor?: "claude" | "github";
      /** The note's and the new reading's version of each changed part, readable (src/changeView.ts). */
      compare?: Partial<Record<Part, PartCompare>>;
    }
  /** `canUseAi`: the page has no recipe data, but the own AI could read it (only on the user's click). */
  | { ok: false; message: string; canUseAi?: boolean };

export interface RefetchOptions {
  format: NoteFormat;
  /** Link target of the cover image to write (a new one); undefined: leave the image as it is. */
  image?: string;
  today: string;
  /** Parts edited by hand (ADR 0006) that the user wants replaced anyway; the other edited parts are kept. */
  replace: Part[];
  /**
   * The note has no fingerprint this version can read, so nothing says what was edited: every part counts as edited by
   * the user and is replaced only if listed in `replace`. For feedback (#120) and proposals (ADR 0007), whose result
   * the user has not asked for part by part; "Fetch again" keeps its rule of ADR 0006 (everything is replaced then).
   */
  unknownEdits?: boolean;
  /** Merging an improvement proposal (ADR 0007): the import state and error to set, and a timeline graphic to add. */
  improve?: ImproveOptions;
  /**
   * Parts the user does not want taken from the new reading, although no hand edit is known (#176: the choice per part
   * in the dialog). They stay as they are, like parts edited by hand and not in `replace`.
   */
  skip?: Part[];
  /**
   * Checked against the text that is replaced, in the same write (compare-and-set, `writeMerged`): false is a conflict,
   * nothing is written. For the merge that also binds the note to a job (`ImproveOptions.job`).
   */
  guard?: (text: string) => boolean;
  /**
   * The way the new text was read (ADR 0008). `planRefetch` writes it into the note's field only when it takes at least
   * one recipe part (or the image) from that reading, so the field names the last reading that wrote content; a run that
   * changes nothing, or whose parts are all kept, leaves it as it is. It is no part of the fingerprint.
   */
  via?: ReadWay;
}

/** What a proposal sets besides the recipe parts: the note's import state (also when it was "offen"), a missing `## Ablauf`. */
export interface ImproveOptions {
  state: ImportState;
  /** One line; without one the error field is emptied. */
  error?: string;
  /** Link target of the timeline SVG; added only if the note has no `## Ablauf` section. */
  timeline?: string;
  /** Written as the note's `auftrag` (#171: a proposal applied to a note that carries another job ID). */
  job?: string;
}

/** What `updatedNote` is given: the parts to keep, as `planRefetch` worked them out (never `replace`). */
type Base = Omit<RefetchOptions, "replace">;
type UpdateOptions = Base & { keep?: Part[] };

/** "Fetch again" is for imported notes from a recipe page; otherwise the reason (a string key). */
export function canRefetch(
  r: Pick<Recipe, "source" | "importState" | "job" | "translationOf">,
): { ok: true } | { ok: false; reason: Key } {
  if (!r.source) return { ok: false, reason: "refetchNoSource" };
  if (r.translationOf) return { ok: false, reason: "refetchTranslation" };
  if (detectSource(r.source).kind !== "webseite") return { ok: false, reason: "refetchPagesOnly" };
  if (!r.importState && !r.job) return { ok: false, reason: "refetchNotImported" };
  return { ok: true };
}

/** Does the page offer another cover image than the note has? Unknown earlier address: only if the note has none. */
export function coverChanged(old: Pick<Recipe, "image">, remembered: string | undefined, coverUrl?: string): boolean {
  if (!coverUrl) return false;
  return !old.image || (remembered !== undefined && remembered !== coverUrl);
}

/** recipeFromSchema's title when the source has none: never written over a real title. */
const NO_TITLE = "Rezept";

// ------------------------------------------------------------------ What is replaced

/**
 * The one decision which parts "Fetch again" really replaces: the ones the source gave (not the placeholder title
 * "Rezept", not a source without steps …) minus the parts to keep. The merge and the fingerprint both use it.
 */
export function replacedParts(fresh: SchemaRecipe, keep: readonly Part[] = []): Set<Part> {
  const given: Record<Part, boolean> = {
    title: fresh.title.trim() !== "" && fresh.title !== NO_TITLE,
    description: !!fresh.description,
    yield: !!fresh.result,
    times: fresh.timeActive !== undefined || fresh.timeTotal !== undefined,
    ingredients: fresh.ingredients.length > 0,
    steps: fresh.steps.length > 0,
    tips: !!fresh.tips?.length,
  };
  return new Set(PARTS.filter((p) => given[p] && !keep.includes(p)));
}

// ------------------------------------------------------------------ Frontmatter

const isEmptyValue = (v: string | undefined) => v === undefined || v.trim() === "" || v.trim() === '""';
const emptyIn = (fm: Record<string, string | string[]>, key: string) => {
  const v = fm[key];
  return v === undefined || (typeof v === "string" ? !v.trim() : v.length === 0);
};

/**
 * The imported frontmatter fields: yield, times and image are replaced when the source has a value; category and
 * author are only filled when the note has none and never into a field the user gave an own name;
 * import state and error only when the note carries them; `updated` always.
 */
function mergeFrontmatter(
  oldFm: string[],
  oldParsed: Record<string, string | string[]>,
  freshFm: string[],
  o: Base,
  replaced: Set<Part>,
): string[] {
  const f = o.format.fields;
  const take = (fm: string[], id: FieldId, how: "replace" | "fill" | "present" | "always"): string[] => {
    const key = keyFor(oldParsed, f, id);
    const value = rawValue(freshFm, f[id]);
    if (value === undefined) return fm;
    // Own field names ("category: tags") are never written: the user's field, the user's content.
    const own = key !== FIELD_PRESETS.de[id] && key !== FIELD_PRESETS.en[id];
    if (how === "fill") return !own && emptyIn(oldParsed, key) && !isEmptyValue(value) ? setValue(fm, key, value) : fm;
    if (how === "present") return key in oldParsed ? setValue(fm, key, value) : fm;
    if (how === "replace" && isEmptyValue(value)) return fm;
    return setValue(fm, key, value);
  };
  let fm = oldFm;
  for (const id of ["yield", "timeActive", "timeTotal"] as const)
    if (replaced.has(id === "yield" ? "yield" : "times")) fm = take(fm, id, "replace");
  if (o.image !== undefined) fm = take(fm, "image", "replace");
  // An invented recipe has no author: an author in a later reading is not filled into it (ADR 0008, #249).
  const value = (id: FieldId) => {
    const v = oldParsed[keyFor(oldParsed, f, id)];
    return typeof v === "string" ? v : undefined;
  };
  const invented = isSuggested({ importVia: readWayFrom(value("importVia")), source: value("source") });
  for (const id of invented ? (["category"] as const) : (["category", "author"] as const)) fm = take(fm, id, "fill");
  for (const id of ["importState", "importError"] as const) fm = take(fm, id, "present");
  if (o.improve) fm = setImportState(fm, oldParsed, o, o.improve);
  if (o.via) fm = setValue(fm, keyFor(oldParsed, f, "importVia"), o.via);
  return take(fm, "updated", "always");
}

/** Import state and error of a proposal: written whether or not the note had the fields (a first version has "offen"). */
function setImportState(
  fm: string[],
  oldParsed: Record<string, string | string[]>,
  o: Base,
  imp: ImproveOptions,
): string[] {
  const f = o.format.fields;
  const stated = setValue(fm, keyFor(oldParsed, f, "importState"), importValue(o.format, imp.state));
  const out = imp.job ? setValue(stated, keyFor(oldParsed, f, "job"), imp.job) : stated;
  const errorKey = keyFor(oldParsed, f, "importError");
  if (imp.error) return setValue(out, errorKey, yaml(imp.error));
  return errorKey in oldParsed ? setValue(out, errorKey, '""') : out;
}

// ------------------------------------------------------------------ Header

/**
 * Header line by line: a real new title, description and cover embed replace the old lines; yield and times are
 * written from the merged frontmatter; the source line and lines the user added stay.
 */
function mergeHead(
  oldHead: string[],
  freshHead: string[],
  o: Base,
  replaced: Set<Part>,
  values: { result?: string; timeActive?: number; timeTotal?: number },
  sections: Section[],
): string[] {
  const old = readHead(oldHead);
  const next = readHead(freshHead);
  // A title the user deleted stays deleted when the edit is kept.
  const title = replaced.has("title") ? (next.title ?? old.title) : old.title;
  const image = o.image !== undefined ? `![[${o.image}]]` : old.image;
  const description = replaced.has("description") && next.description.length ? next.description : old.description;
  const lang = noteLangOf(sections, old.facts, o.format.lang);
  // The key facts line is written again only when yield or times were replaced; otherwise it stays as it is.
  const facts = replaced.has("yield") || replaced.has("times") ? (keyFactsLine(values, lang) ?? old.facts) : old.facts;
  const blocks = [[title], [image], description, [facts], [old.source], old.other].map((b) =>
    b.filter((l): l is string => !!l),
  );
  return [...blocks.filter((b) => b.length).flatMap((b) => [...b, ""])];
}

// ------------------------------------------------------------------ The note

/** The note as it becomes after "Fetch again": the old note with the imported parts of `fresh` put in. */
export function updatedNote(oldText: string, fresh: SchemaRecipe, o: UpdateOptions): string {
  const replaced = replacedParts(fresh, o.keep);
  const f = o.format;
  const eol = oldText.includes("\r\n") ? "\r\n" : "\n";
  const old = splitNote(oldText);
  const oldParsed = old.fm ? readFrontmatter(oldText).fm : {};
  const source = old.fm ? rawValue(old.fm, keyFor(oldParsed, f.fields, "source")) : undefined;
  const oldRecipe = parseRecipe("", oldText, 0, f.fields);
  // Lines under the steps of the note go with the steps only if every one of them finds its step again.
  const withLines = replaced.has("steps") ? { ...fresh, steps: withKeptLines(fresh.steps, oldRecipe.steps) } : fresh;
  const freshText = recipeNote(withLines, {
    source: source?.replace(/^"|"$/g, ""),
    image: o.image ?? oldRecipe.image,
    today: o.today,
    format: f,
  });
  const next = splitNote(freshText);

  const fm = old.fm && next.fm ? mergeFrontmatter(old.fm, oldParsed, next.fm, o, replaced) : old.fm;
  const merged = fm ? parseRecipe("", ["---", ...fm, "---"].join("\n"), 0, f.fields) : undefined;
  const head = mergeHead(
    old.head,
    next.head,
    o,
    replaced,
    {
      result: merged?.result ?? fresh.result,
      timeActive: merged?.timeActive ?? fresh.timeActive,
      timeTotal: merged?.timeTotal ?? fresh.timeTotal,
    },
    old.sections,
  );

  // Only the first section of a kind is replaced; a second one with the same name stays as the user wrote it.
  const kept = old.sections.map((s) => ({ ...s }));
  const missing: Section[] = [];
  for (const part of LIST_PARTS) {
    const n = replaced.has(part) ? importedSection(next.sections, part) : undefined;
    if (!n) continue;
    const target = importedSection(kept, part);
    if (target) target.lines = n.lines;
    else missing.push(n);
  }
  // Imported sections the note did not have yet go in before attempts and notes.
  const at = kept.findIndex((s) => s.key === "versuche" || s.key === "notizen");
  kept.splice(at < 0 ? kept.length : at, 0, ...missing);
  // A proposal's timeline graphic goes in only where the note has none; it sits before the ingredients.
  if (o.improve?.timeline && !kept.some((s) => s.key === "ablauf"))
    kept.unshift(timelineSection(f.lang, o.improve.timeline));

  const written = joinNote(fm, head, kept, eol);
  const stored = storedField(oldRecipe);
  if (!fm || stored.foreign) return written;
  const hashes = mergedHashes({
    stored,
    replaced,
    gives: replacedParts(fresh),
    keep: o.keep ?? [],
    now: fingerprints(written, f.fields),
    given: fingerprints(freshText, f.fields),
  });
  const field = keyFor(oldParsed, f.fields, "importHash");
  return joinNote(setValue(fm, field, formatHash(hashes, stored.extra)), head, kept, eol);
}

/**
 * `planMerge` plus the assumption part (ADR 0011): when the merge writes, the note's state and reason line follow the
 * markers of the merged steps (the plugin's own sentence, `teilweise`, a confirmation that no longer holds). The one
 * place for the preview, the decision and the write; the state change it makes is listed as one change ("state"). A merge that ends with the text it started from has nothing
 * to write: the state change it would have made is no change then.
 */
export function planRefetch(
  oldText: string,
  fresh: SchemaRecipe,
  o: RefetchOptions,
): { text: string; changes: Change[]; edited: Part[]; kept: Part[]; full: string } {
  const plan = planMerge(oldText, fresh, o);
  if (plan.text === oldText) return plan;
  const text = withAssumptionPart(plan.text, o.format);
  // Nothing to write after all: the state change the merge would have made is no change.
  if (text === oldText) return { ...plan, text, changes: plan.changes.filter((c) => isEditablePart(c.part)) };
  // A proposal lists its state change; so does any merge that leaves assumed steps in the note.
  if (!o.improve && !assumptionInfo(text, o.format).present) return text === plan.text ? plan : { ...plan, text };
  // Compared as the pages show it (#720): a state the user saw already is no change.
  const asShown = (t: string) => ({ ...parseRecipe("", t, 0, o.format.fields), ...shownImportState(t, o.format) });
  const [was, now] = [asShown(oldText), asShown(text)];
  const state = was.importState !== now.importState || (was.importError ?? "") !== (now.importError ?? "");
  const changes = plan.changes.filter((c) => c.part !== "state");
  return { ...plan, text, changes: state ? [...changes, { part: "state" }] : changes };
}

/**
 * The new text of the note, what the source differs in, which parts were edited by hand since the import (`edited`;
 * none known without a stored fingerprint) and which of those are kept (`kept`: edited and not in `o.replace`, or in
 * `o.skip`). `full`: the note as it would be if every part were taken (what the dialog shows as "after").
 * Nothing to write (no changes, or only kept parts differ): the same text as before.
 */
function planMerge(
  oldText: string,
  fresh: SchemaRecipe,
  o: RefetchOptions,
): { text: string; changes: Change[]; edited: Part[]; kept: Part[]; full: string } {
  const { replace, skip = [], unknownEdits: _all, via, ...base } = o;
  const fields = o.format.fields;
  const old = parseRecipe("", oldText, 0, fields);
  const edited = o.unknownEdits ? [...PARTS] : editedParts(oldText, fields, storedHashes(old), old);
  const kept = PARTS.filter((p) => skip.includes(p) || (edited.includes(p) && !replace.includes(p)));
  const all = updatedNote(oldText, fresh, base);
  const changes = changesBetween(oldText, all, fields, old);
  const text = kept.length ? updatedNote(oldText, fresh, { ...base, keep: kept }) : all;
  // With kept parts the note may change in nothing but its fingerprints: that alone is not written.
  const applied = kept.length ? changesBetween(oldText, text, fields, old) : changes;
  const extra = o.improve ? improveChanges(old, o.improve) : [];
  if (!applied.length && !extra.length)
    return { text: oldText, changes: [...changes, ...extra], edited, kept, full: all };
  // The way (ADR 0008) is that of the last reading that wrote recipe content: set only if a part was really taken.
  const written =
    via && !isSuggested(old) && applied.length
      ? updatedNote(oldText, fresh, { ...base, keep: kept.length ? kept : undefined, via })
      : text;
  return { text: written, changes: [...changes, ...extra], edited, kept, full: all };
}

export { changesBetween } from "./refetchChanges";

// Backup and remembered cover addresses live in src/refetchBackup.ts.
export * from "./refetchBackup";
