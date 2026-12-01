// Starts processing of new recipes from the plugin. Two interchangeable processors; both write the finished
// note into the recipe folder and push; the plugin sees it after the Git sync and closes the job.
//  - "claude": the scheduled task "Rezept-Import" through its API access (fire endpoint).
//  - "github": workflow "Rezept importieren" via workflow_dispatch; fallback without Claude, with its own AI adapter
//    (OpenAI-compatible, e.g. a local model on a server, or the Anthropic API) and Apify for social networks.
// Contract (input, output, errors): docs/import-contract.md.
// The processor types, the secret IDs, the states and times of a job, the choice of the processor and its status texts.
// The requests are in src/processorRequest.ts, the check of open jobs in src/jobCheck.ts. Pure, tested in tests/processor.test.ts.
import { tr } from "./i18n";
import type { Job, JobErrorKey } from "./types";

/**
 * "none": no AI at all (pasted text by rules, websites and social media posts read locally). Social media posts
 * (src/socialFlow.ts) are read by the plugin itself unless "claude" or "github" is chosen on purpose.
 */
export type Processor = "auto" | "none" | "claude" | "github" | "ai";
export type ActiveProcessor = "claude" | "github" | "ai";

/** Secrets in Obsidian's secret storage (per device, never in the vault or in Git). */
export const CLAUDE_TOKEN_ID = "rezepte-claude-token";
export const GITHUB_TOKEN_ID = "rezepte-github-token";
/** No default: everyone sets up their own processor (docs/import-contract.md). */
export const DEFAULT_REPO = "";
/** ID of your own scheduled task (trig_…). Not a secret; the token is. */
export const DEFAULT_ROUTINE = "";
/** After this many minutes without a note a job counts as failed (a run usually takes 2 to 5 min., the Git sync on a phone adds to it). */
export const WAIT_MIN = 20;
/** From here on the card shows "dauert länger" with a link to the run and "Nochmal" (a run usually takes 2 to 5 minutes). */
export const SLOW_MIN = 8;

/** State of an open job for display. */
export function jobState(
  a: { since: number; error?: string; errorKey?: JobErrorKey },
  now: number,
): "laeuft" | "langsam" | "fehler" {
  if (jobFailed(a)) return "fehler";
  return now - a.since > SLOW_MIN * 60_000 ? "langsam" : "laeuft";
}

/** A running job can be retried only after this many minutes, and then only after a question (cost, duplicates). */
export const RETRY_AFTER_MIN = 2;

/**
 * "Retry" on a job: a failed one at once ("free"); one that is still running only after RETRY_AFTER_MIN minutes
 * ("wait" before, "confirm" after: the run cannot be stopped, a second one can mean double cost and duplicate notes).
 */
export function retryGuard(
  a: { since: number; error?: string; errorKey?: JobErrorKey },
  now: number,
): "free" | "wait" | "confirm" {
  if (jobFailed(a)) return "free";
  return now - a.since < RETRY_AFTER_MIN * 60_000 ? "wait" : "confirm";
}

/** Has a job waited longer than WAIT_MIN minutes? */
export const jobTimedOut = (a: { since: number }, now: number) => now - a.since > WAIT_MIN * 60_000;

export const jobFailed = (a: { error?: string; errorKey?: JobErrorKey }) => !!(a.error || a.errorKey);

/** Nothing more is expected for this job: its note was deleted (`dropped`) or its proposal discarded elsewhere (#160). */
export const letGo = (j: Pick<Job, "dropped" | "discarded">): boolean => !!(j.dropped || j.discarded);

/** Error text of a job in the current language: known errors from their key, free messages as they are. */
export function jobError(a: { error?: string; errorKey?: JobErrorKey }): string | undefined {
  return a.errorKey ? tr(a.errorKey, { n: WAIT_MIN }) : a.error;
}

export const routineValid = (id: string) => /^trig_[A-Za-z0-9]{10,}$/.test(id.trim());
export const repoValid = (r: string) => /^[\w.-]+\/[\w.-]+$/.test(r.trim());

/** Which processor is used? "none": null (no AI). "auto": Claude if set up, otherwise GitHub, otherwise the user's own AI (issue #5). */
export function chooseProcessor(
  processor: Processor,
  claudeReady: boolean,
  githubReady: boolean,
  aiReady = false,
): ActiveProcessor | null {
  if (processor === "none") return null;
  if (processor === "claude") return claudeReady ? "claude" : null;
  if (processor === "github") return githubReady ? "github" : null;
  if (processor === "ai") return aiReady ? "ai" : null;
  return claudeReady ? "claude" : githubReady ? "github" : aiReady ? "ai" : null;
}

/** Display name of a processor. */
export const processorName = (p: ActiveProcessor): string =>
  p === "claude" ? "Claude" : p === "github" ? tr("setGithubAction") : tr("setOwnAi");

export type Ready = { claude: boolean; github: boolean; ai: boolean };

/** The chosen processor if it is a concrete one that is not fully set up. */
const chosenMissing = (chosen: Processor, ready: Ready): ActiveProcessor | null =>
  chosen === "claude" || chosen === "github" || chosen === "ai" ? (ready[chosen] ? null : chosen) : null;

/** "X is chosen but not fully set up." plus the processors that can read social media and are set up. */
function notReadyText(chosen: ActiveProcessor, ready: Ready): string {
  const others = (["claude", "github"] as const).filter((p) => ready[p] && p !== chosen).map(processorName);
  const base = tr("chosenNotReady", { chosen: processorName(chosen) });
  if (!others.length) return base;
  return `${base} ${tr(others.length > 1 ? "otherReadyMany" : "otherReady", { others: others.join(` ${tr("and")} `) })}`;
}

/**
 * Why a link that needs a processor cannot be imported, in one place: `short` for the pill in the import dialog,
 * `long` for the hint, `notReady` (chosen but not fully set up) for the offline text hint. Alternatives named are
 * only those that can read pages for the plugin (Claude, GitHub). Social media is read by the plugin itself and
 * rarely needs this (src/socialFlow.ts).
 */
export function processorStatus(chosen: Processor, ready: Ready): { short: string; long: string; notReady?: string } {
  const missing = chosenMissing(chosen, ready);
  const notReady = missing ? notReadyText(missing, ready) : undefined;
  if (missing) return { short: tr("notSetUp", { chosen: processorName(missing) }), long: notReady!, notReady };
  return { short: chosen === "none" ? tr("viaNoAi") : tr("viaNone"), long: tr("noProcessorHint") };
}

/** Message when a page has no recipe data and nothing can take over. */
export function noRecipeDataMessage(chosen: Processor, ready: Ready): string {
  const missing = chosenMissing(chosen, ready);
  if (missing) return notReadyText(missing, ready);
  return tr(chosen === "none" ? "noneNoRecipeData" : "noRecipeData");
}

/** What a retry of a job passes on: an improvement job stays one, with its hint; it gets a new ID like every run. */
export const retryImprove = (old: Job): { feedback?: string } | undefined =>
  old.improve ? { ...(old.feedback ? { feedback: old.feedback } : {}) } : undefined;
