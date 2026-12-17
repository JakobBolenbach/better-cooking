// The counts the "Fetch prices" bar shows while a run is on (issue #393): the requests of a chain (sent, done, the total where the chain knows it), the seconds
// a chain has run, and the time left of the run, which is given only when it can be worked out from known requests (never guessed). Pure, no Obsidian, no
// clock: the caller passes the time. The events come from the guarded fetch (`RequestEvent`, src/fetchProgress.ts); the service keeps one count per chain.
// Tested in tests/fetchCounts.test.ts.

import type { RequestEvent, StoreProgress } from "./fetchProgress";
import { trIn, type Lang } from "./i18n";

/** What one chain's requests have been in this run. */
export interface RequestCount {
  sent: number;
  /** Requests that ended, with an answer or without one. */
  done: number;
  /** The requests of the part that runs, as far as it knows (requests sent when it said so plus those it knew were to follow); absent when unknown. It is the chain's whole count only when no later part is planned (`StoreProgress.later`). */
  total?: number;
  /** More requests follow beyond `total`, and nobody knows how many. */
  open?: true;
  /** Requests that got an answer, and the sum of their times in ms (the average answer time of the run). */
  answers: number;
  answerMs: number;
}

export const NO_REQUESTS: RequestCount = { sent: 0, done: 0, answers: 0, answerMs: 0 };

/** The count after an event of the guarded fetch. A total that proves too low (more requests sent than it said) is dropped, not trusted. */
export function countRequest(count: RequestCount | undefined, e: RequestEvent): RequestCount {
  const c = count ?? NO_REQUESTS;
  if (e.phase === "done") {
    return {
      ...c,
      done: c.done + 1,
      ...(e.ms !== undefined ? { answers: c.answers + 1, answerMs: c.answerMs + e.ms } : {}),
    };
  }
  const { total: _total, open: _open, ...rest } = c;
  const sent = c.sent + 1;
  if (e.ahead !== undefined)
    return { ...rest, sent, total: sent + e.ahead, ...(e.open ? { open: true as const } : {}) };
  return c.total !== undefined && sent <= c.total ? { ...c, sent } : { ...rest, sent };
}

/**
 * "7 of 18 requests", "7 requests", "1 request" (also for a total of one, and for a total that more may follow); empty before the first request ended.
 * `last` says that no later part of the chain is planned: only then is the total the chain's own, else it would be passed (the regular prices follow).
 */
export function requestsText(c: RequestCount | undefined, lang: Lang, last: boolean): string {
  if (!c || c.done === 0) return "";
  // A total with more to follow beyond it, or before a later part, is no promise: only the count is shown. One request of one is no plural.
  if (last && c.total !== undefined && !c.open && c.total >= c.done && c.total > 1)
    return trIn(lang, "fetchReqOf", { n: c.done, total: c.total });
  return trIn(lang, c.done === 1 ? "fetchReqOne" : "fetchReqMany", { n: c.done });
}

/** Whole seconds between two times (never negative). */
export const secondsBetween = (from: number, to: number): number => Math.max(0, Math.floor((to - from) / 1000));

/** The seconds a chain has run: until it was done, else until `now`. Undefined when its start is unknown. */
export function chainSeconds(s: StoreProgress, now: number): number | undefined {
  return s.began === undefined ? undefined : secondsBetween(s.began, s.until ?? now);
}

/**
 * Seconds left of the run, or undefined when nobody can say. Only when every chain that is not done has a known total that nothing is known to
 * follow (no open end, no later part of the chain planned), has answered at least twice (one sample is no average), and there is no waiting chain:
 * the chains run side by side, so the longest of them decides. A chain needs about (pause + its average answer time) per request.
 */
export function remainingSeconds(stores: readonly StoreProgress[], gapMs: number): number | undefined {
  let longest: number | undefined;
  for (const s of stores) {
    if (s.step === "done") continue;
    const c = s.requests;
    if (!c || c.total === undefined || c.open || s.later !== false || c.answers < 2) return undefined;
    const left = (Math.max(0, c.total - c.done) * (gapMs + c.answerMs / c.answers)) / 1000;
    longest = Math.max(longest ?? 0, left);
  }
  return longest !== undefined && longest > 0 ? longest : undefined;
}

/** "about 25 s left": under 5 s in whole seconds (up), under a minute in steps of 5 s, then in minutes. Empty for no estimate. */
export function remainingText(seconds: number | undefined, lang: Lang): string {
  if (seconds === undefined || !(seconds > 0)) return "";
  if (seconds < 5) return trIn(lang, "fetchLeftS", { n: Math.ceil(seconds) });
  if (seconds < 57.5) return trIn(lang, "fetchLeftS", { n: Math.max(5, Math.round(seconds / 5) * 5) });
  return trIn(lang, "fetchLeftMin", { n: Math.max(1, Math.round(seconds / 60)) });
}

/** The line for screen readers: changes only when a chain is done, so a polite live region does not speak at every request. */
export function doneText(stores: readonly StoreProgress[], lang: Lang): string {
  const done = stores.filter((s) => s.step === "done").length;
  return stores.length ? trIn(lang, "fetchChainsDone", { done, all: stores.length }) : "";
}

/** The stores after an event of the guarded fetch of chain `id`. */
export const withRequest = (stores: readonly StoreProgress[], id: string, e: RequestEvent): StoreProgress[] =>
  stores.map((s) => (s.id === id ? { ...s, requests: countRequest(s.requests, e) } : s));

/**
 * The stores after chain `id` moved to a step. `since` is when it began; `later` says whether another part of the chain is planned (set anew at every
 * step, kept only when given). Only the move to the regular prices starts a new part and forgets the total and the open end of the requests; the steps
 * of one download (flyer, late, reading) keep them. A chain that is done keeps its counts and gets its end time, so its line stays as it was.
 */
export function withStep(
  stores: readonly StoreProgress[],
  id: string,
  to: { step: StoreProgress["step"]; since: number; later?: boolean; mb?: number },
): StoreProgress[] {
  return stores.map((s) => {
    if (s.id !== id) return s;
    const { later: _before, ...rest } = s;
    // A new part of the chain (the regular prices after the offers) forgets the total and the open end of the one before: they would be read as its own.
    // Only that move is a new part: the steps of one download (flyer, late, reading) are not.
    const fresh = to.step === "regular" && s.step !== "regular";
    const { total: _total, open: _open, ...counts } = s.requests ?? NO_REQUESTS;
    return {
      ...rest,
      step: to.step,
      ...(fresh && s.requests ? { requests: counts } : {}),
      // The seconds of a chain count from its first step, not from the start of the run (a chain that waits, the reference one, has none yet).
      ...(to.step !== "waiting" && (to.step !== "done" || s.began !== undefined) ? { began: s.began ?? to.since } : {}),
      // `late` is the same download as `flyer`, still running: its seconds go on counting from the start.
      since: to.step === "late" ? (s.since ?? to.since) : to.since,
      ...(to.step === "done" ? { until: to.since } : {}),
      ...(to.later !== undefined ? { later: to.later } : {}),
      // The size the flyer states, shown with the step of its download.
      ...(to.mb !== undefined ? { mb: to.mb } : {}),
    };
  });
}
