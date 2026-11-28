// The card of a proposal that no note carries the job ID of (#156, #171, ADR 0007): waiting for another device to sync,
// a note of the same source that the proposal can be applied to, or a real orphan. Reads the notes of the recipe
// folder for a note with the same source; the decision itself is pure (src/improveWait.ts). Used by src/improveService.ts.
import type BetterCookingPlugin from "./main";
import type { Orphan, Proposal } from "./improve";
import { carriesJob } from "./improveTarget";
import { orphanWait, recheckIn, sameSourceNote } from "./improveWait";
import { recipeStubs } from "./recipeStubs";
import { noteName } from "./parse";
import type { Job } from "./types";

/** The card and, for a waiting one, in how many ms to look at the proposal again. */
export function cardWithoutNote(
  p: BetterCookingPlugin,
  o: { path: string; job: string; title: string; source?: string; firstSeen: number; known?: Job },
): { card: Orphan; recheck?: number } {
  const now = Date.now();
  const same = sameSourceNote(o.source, recipeStubs(p));
  const wait = orphanWait({ now, firstSeen: o.firstSeen, job: o.known, sameSource: !!same });
  const base = { path: o.path, job: o.job, title: o.title };
  if (wait === "orphan") return { card: { ...base, kind: "orphan" } };
  // The `auftrag` the note carries now: the apply of "diverged" binds it to the proposal's job only if it still has it.
  const note = same && { path: same.path, title: noteName(same.path), job: same.job?.trim() || undefined };
  const card: Orphan = {
    ...base,
    kind: wait,
    ...(note ? { note } : {}),
    ...(wait === "waiting" ? { since: o.firstSeen } : {}),
  };
  // Only "waiting" has a timer; "diverged" is an end state that notes' events look at again.
  return wait === "waiting" ? { card, recheck: recheckIn(now, o.firstSeen) } : { card };
}

/**
 * What a proposal without a note comes to once the grace period is over: a failed proposal of an own job (or of a job a
 * note carries) is trashed (`trash`); a note that carries the job ID but is no target (not "offen", job unknown here) is
 * "claimed", never a recipe of its own; otherwise the card of `cardWithoutNote`.
 */
export async function judgeNoNote(
  p: BetterCookingPlugin,
  o: { path: string; read: Proposal; title: string; first: number; job: Job | undefined; mine: boolean },
): Promise<{ trash: true } | { card: Orphan; recheck?: number }> {
  const claimed = await carriesJob(p, o.read.job);
  if (o.read.state === "fehler" && (o.mine || claimed)) return { trash: true };
  if (claimed) return { card: { path: o.path, job: o.read.job, title: o.title, kind: "claimed" } };
  return cardWithoutNote(p, {
    path: o.path,
    job: o.read.job,
    title: o.title,
    source: o.read.recipe.source,
    firstSeen: o.first,
    known: o.job,
  });
}
