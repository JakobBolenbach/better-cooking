// The plan of the command "Move my notes into Better Cooking" (ADR 0015): which note goes where, how many links point at it, which move a
// collision blocks, and the pair "Stores note and `Prices/`" that is blocked or moved as a whole. Pure, tests in tests/moveNotesPlan.test.ts;
// src/moveNotesService.ts reads the vault and does the moves.
import { nameKey } from "./folder";
import { PRIVATE_FOLDER, RECIPES_FOLDER, TREE_FOLDER } from "./layout";
import type { NoteLang } from "./noteFormat";
import { attachmentsFolder, autoPlace } from "./receiptPlaces";
import type { Job } from "./types";

/** The kinds of what moves. The receipts (step 5 of ADR 0015) are one item per place: the marked notes and the originals they link, file by file. */
export type MoveKind = "shoppingList" | "mealPlan" | "storesNote" | "cardsNote" | "prices" | "recipes" | "receipts";

/** Why a move does not happen: the target exists, differs only in case or Unicode form, another move has the same target, or the other of the pair is blocked. */
export type Collision = "exists" | "case" | "twice" | "pair";

/** One receipt of a place: its note (moves to `noteTo` unless it lies in the target already) and the original it links (moves to `original.to`). */
export interface ReceiptMove {
  note: string;
  noteTo?: string;
  original?: { from: string; to: string };
}

/** A marked note found in a place of the set of ADR 0014, and the path of the original its `original` link resolves to. */
export interface ReceiptFound {
  place: string;
  note: string;
  original?: string;
}

export interface MoveItem {
  kind: MoveKind;
  from: string;
  to: string;
  /** A folder (the recipes, the prices). */
  folder: boolean;
  /** Links in other notes that point at it (for a folder: at anything inside). */
  links: number;
  collision?: Collision;
  /** Receipts only: what moves from this place. */
  receipts?: ReceiptMove[];
  /** Receipts only: how many receipts stay because a target is taken (their note or their original). */
  blocked?: number;
}

export interface MoveInput {
  lang: NoteLang;
  /** What exists today: the path of a note or folder that is there; undefined for what is not. */
  from: Partial<Record<MoveKind, string>>;
  /** Is the path taken at the target: "exact" (that name), "case" (a name that differs only in case or Unicode form), null (free)? */
  taken: (path: string) => "exact" | "case" | null;
  linksTo: (path: string, folder: boolean) => number;
  /** The marked receipts of every place of the set, found by their marker (never a note that only lies there). */
  receipts?: readonly ReceiptFound[];
}

const KINDS: readonly MoveKind[] = ["shoppingList", "mealPlan", "storesNote", "cardsNote", "prices", "recipes"];
const base = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** The place a kind goes to in the tree; the notes keep their names. */
export function targetOf(kind: MoveKind, from: string, lang: NoteLang): string {
  if (kind === "recipes") return `${TREE_FOLDER}/${RECIPES_FOLDER}`;
  if (kind === "cardsNote") return `${TREE_FOLDER}/${PRIVATE_FOLDER[lang]}/${base(from)}`;
  return `${TREE_FOLDER}/${base(from)}`;
}

/** Is the path in the tree already? Then it does not move. */
export const inTree = (path: string): boolean => nameKey(path).startsWith(`${nameKey(TREE_FOLDER)}/`);

/**
 * All moves that remain, in the order they are made: the receipts first (a receipts folder may lie inside the recipe folder or beside the shopping
 * list, and must leave before that folder moves with them), then the Stores note and `Prices/` (the pair) among the others.
 */
export function planMove(i: MoveInput): MoveItem[] {
  const items: MoveItem[] = [];
  for (const kind of KINDS) {
    const from = i.from[kind];
    if (from === undefined || inTree(from)) continue;
    const folder = kind === "prices" || kind === "recipes";
    items.push({ kind, from, to: targetOf(kind, from, i.lang), folder, links: i.linksTo(from, folder) });
  }
  const seen = new Map<string, number>();
  for (const m of items) seen.set(nameKey(m.to), (seen.get(nameKey(m.to)) ?? 0) + 1);
  for (const m of items) {
    const t = i.taken(m.to);
    if (t) m.collision = t === "exact" ? "exists" : "case";
    else if ((seen.get(nameKey(m.to)) ?? 0) > 1) m.collision = "twice";
  }
  // The prices folder carries the fetch state of the Stores note: if one of the two is blocked, both stay.
  const pair = items.filter((m) => m.kind === "storesNote" || m.kind === "prices");
  if (pair.some((m) => m.collision)) for (const m of pair) m.collision ??= "pair";
  return [...receiptItems(i), ...items];
}

const YEAR = /^\d{4}$/;
const under = (path: string, folder: string): boolean => nameKey(path).startsWith(`${nameKey(folder)}/`);

/** The folder the receipts go to: the tree's place in the note language. */
export const receiptsTarget = (lang: NoteLang): string => autoPlace("tree", lang);

/** A receipt note keeps its year folder (four digits) and its name, whatever folders lay above them: never a doubled folder. */
export function receiptTarget(note: string, target: string): string {
  const parts = note.split("/");
  const name = parts.pop() ?? note;
  const year = parts.pop();
  return year && YEAR.test(year) ? `${target}/${year}/${name}` : `${target}/${name}`;
}

/** One item per place that holds receipts to move. A receipt whose target is taken stays, with its original; an item with no free receipt is a collision. */
function receiptItems(i: MoveInput): MoveItem[] {
  const target = receiptsTarget(i.lang);
  const att = attachmentsFolder(target, i.lang);
  const claimed = new Set<string>();
  const byPlace = new Map<string, ReceiptFound[]>();
  for (const r of i.receipts ?? []) byPlace.set(r.place, [...(byPlace.get(r.place) ?? []), r]);
  const out: MoveItem[] = [];
  for (const [place, found] of byPlace) {
    const moves: ReceiptMove[] = [];
    let blocked = 0;
    for (const r of found) {
      const noteTo = under(r.note, target) ? undefined : receiptTarget(r.note, target);
      const orig =
        r.original && !under(r.original, att) ? { from: r.original, to: `${att}/${base(r.original)}` } : undefined;
      if (!noteTo && !orig) continue;
      const targets = [noteTo, orig?.to].filter((t): t is string => t !== undefined);
      if (targets.some((t) => i.taken(t) || claimed.has(nameKey(t)))) blocked++;
      else {
        for (const t of targets) claimed.add(nameKey(t));
        moves.push({ note: r.note, ...(noteTo ? { noteTo } : {}), ...(orig ? { original: orig } : {}) });
      }
    }
    if (!moves.length && !blocked) continue;
    const links = i.linksTo(place, true);
    out.push({
      kind: "receipts",
      from: place,
      to: target,
      folder: true,
      links,
      receipts: moves,
      blocked,
      ...(moves.length ? {} : { collision: "exists" as const }),
    });
  }
  return out;
}

/** The two moves of the pair exist: the unfinished-move mark is needed before the first of them. */
export const hasPair = (items: readonly MoveItem[]): boolean =>
  items.some((m) => m.kind === "storesNote" && !m.collision) && items.some((m) => m.kind === "prices" && !m.collision);

/** A path under `from` (a folder, or the note itself) goes under `to`; any other path stays. */
export function rebasePath(path: string, from: string, to: string): string {
  const key = nameKey(from);
  const kk = nameKey(path);
  return kk === key ? to : kk.startsWith(`${key}/`) ? `${to}${path.slice(from.length)}` : path;
}

/** A record whose keys are note paths: the keys under `from` (a folder, or the note itself) go under `to`. Other keys and all values stay. */
export function rebaseKeys<T>(rec: Record<string, T>, from: string, to: string): Record<string, T> {
  return Object.fromEntries(Object.entries(rec).map(([k, v]) => [rebasePath(k, from, to), v]));
}

/** The paths an open job remembers (the note, the failure note, the review's proposal and target, the notes of replaced runs) follow a move. */
export function rebaseJob(job: Job, from: string, to: string): Job {
  const at = (p: string) => rebasePath(p, from, to);
  const out: Job = { ...job };
  if (job.note) out.note = at(job.note);
  if (job.failedNote) out.failedNote = at(job.failedNote);
  if (job.review) out.review = { proposal: at(job.review.proposal), target: at(job.review.target) };
  if (job.retryOf) out.retryOf = job.retryOf.map((o) => (o.note ? { ...o, note: at(o.note) } : o));
  return out;
}
