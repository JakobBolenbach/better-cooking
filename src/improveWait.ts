// A proposal without a note is not at once a recipe of its own (#156, ADR 0007). Feedback on one device rebinds the
// note to a new job ID (`import: offen`); until that device has pushed, another device pulls the proposal but no note
// carries its job ID. "Save as a new recipe" would then make a duplicate. Pure rules, tested in tests/improveWait.test.ts.
import { keyOf } from "./source";
import { jobFailed, jobTimedOut } from "./processor";
import { locale, tr } from "./i18n";
import type { Job } from "./types";

/**
 * How long a proposal without a note may wait for the device that rebinds the note to sync it. 24 hours: a phone that
 * has no connection or is not opened for a day is the usual cause, the first look at the proposal on this device is
 * the clock (not the file time of the proposal, which says when the processor wrote it, possibly long before this
 * device pulled it, and not the file time that a pull sets as it likes). A longer wait only delays a card whose recipe
 * is really gone; a shorter one risks the duplicate. SeenStore keeps these times for the 200 newest proposals.
 */
export const SYNC_WAIT_MS = 24 * 60 * 60 * 1000;

/** The first recipe note with the same source (the key of the duplicate check, src/source.ts `keyOf`) as the proposal, without translations and failure notes. */
export function sameSourceNote<R extends { source?: string; importState?: string; translation?: string }>(
  source: string | undefined,
  notes: readonly R[],
): R | undefined {
  const key = keyOf(source);
  // A translation and a failure note carry the source too but are not the recipe the proposal belongs to.
  return key ? notes.find((n) => keyOf(n.source) === key && !n.translation && n.importState !== "fehler") : undefined;
}

/** Is the job (known on this device) over: it failed, its end was written, or its time ran out? Then no one here expects its proposal. */
const jobOver = (j: Pick<Job, "since" | "error" | "errorKey" | "timedOut">, now: number): boolean =>
  jobFailed(j) || !!j.timedOut || jobTimedOut(j, now);

/**
 * What a proposal without a note is (#156, #171). The note that carries its job ID is missing, so:
 *  - "diverged": a note with the same source exists and the job does not expect the proposal any more: the job is over
 *    on this device (failed, timed out), or unknown here and `SYNC_WAIT_MS` have passed. The note's `auftrag` is
 *    another one, most likely because a sync overwrote the rebinding; the user may apply the proposal to it;
 *  - "waiting": the job is unknown here (or still open) and the proposal is young, or the job is open: the device that
 *    rebinds the note may not have synced it yet. The card says since when it waits and until when at most;
 *  - "orphan": nothing of this is the case and there is no note of the same source: save as a new recipe or discard.
 * A job that is over without a note of the same source does not make the proposal a card of its own at once: it waits
 * and ages like an unknown one (the note may still arrive).
 */
export function orphanWait(i: {
  now: number;
  firstSeen: number;
  /** The proposal's job as this device knows it, if it does. */
  job: Pick<Job, "since" | "error" | "errorKey" | "timedOut"> | undefined;
  /** A note of the proposal exists: the job's own note, or one with the same source. */
  sameSource: boolean;
  /** That note is taken (an open job of another run, or a review waits on it): nothing may be applied to it now. */
  busy?: boolean;
}): "waiting" | "diverged" | "orphan" {
  const over = !!i.job && jobOver(i.job, i.now);
  const young = i.now - i.firstSeen < SYNC_WAIT_MS;
  if (i.sameSource && i.busy) return "waiting";
  if (i.sameSource && over) return "diverged";
  if (young) return "waiting";
  if (!i.sameSource) return "orphan";
  // A job that is still open here is waited for until it is over; an unknown one has had its time.
  return i.job ? "waiting" : "diverged";
}

/** Since when and until when at most a proposal waits, for the card (times as the user's locale writes them). */
export function waitSpan(now: number, firstSeen: number): { since: string; until: string } {
  const min = Math.max(Math.floor((now - firstSeen) / 60_000), 0);
  const since = min < 60 ? tr("waitMinutes", { n: min }) : tr("waitHours", { h: Math.floor(min / 60), m: min % 60 });
  const end = new Date(firstSeen + SYNC_WAIT_MS);
  const day = end.toDateString() === new Date(now).toDateString() ? {} : { weekday: "short" as const };
  // Past the end (the note is busy, the card waits for it): no time to name.
  const until =
    end.getTime() <= now ? "" : end.toLocaleString(locale(), { ...day, hour: "2-digit", minute: "2-digit" });
  return { since, until };
}

/** When to look again at a waiting proposal: when the waiting time ends, but at least every 10 minutes (a note may arrive). */
export const recheckIn = (now: number, firstSeen: number): number => {
  const left = firstSeen + SYNC_WAIT_MS - now;
  return left > 0 ? Math.min(left + 1000, 10 * 60_000) : 10 * 60_000;
};
