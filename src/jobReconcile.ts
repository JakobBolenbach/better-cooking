// Closes the open jobs against the notes in the recipe folder: announces a recipe that arrived, marks a job whose
// failure note arrived, and reports a failure once on this device (rules: src/jobCheck.ts, src/importFailure.ts).
import { Notice, TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import { arrivedNote } from "./assumptionWrite";
import { checkJobs, settleJobs } from "./jobCheck";
import { newlyReported } from "./importFailure";
import { cleanFailureChain } from "./failureService";
import { deviceId } from "./importSyncService";
import { findingsText } from "./importCheck";
import { keyOf } from "./source";
import { tr } from "./i18n";
import type { Recipe } from "./types";
import { LOCAL_KEYS } from "./localKeys";

const REPORTED_KEY: string = LOCAL_KEYS.failedReported;

/** IDs of the jobs whose failure was announced on this device (Obsidian's local storage, not synchronised). */
function reportedIds(p: BetterCookingPlugin): string[] {
  try {
    const v: unknown = JSON.parse(String(p.app.loadLocalStorage(REPORTED_KEY) ?? "[]"));
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * A note a processor wrote has arrived (ADR 0011): normally it is not written (the pages show the assumption part
 * themselves). One that carries a confirmation or fingerprint is cleaned at once (`arrivedNote`), compare-and-set
 * inside one `vault.process`.
 */
async function settleArrived(p: BetterCookingPlugin, path: string) {
  const file = p.app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return;
  const format = p.noteFormat();
  try {
    // Read from the disk, not the cache: a stale copy must not decide that nothing is to drop. The write decides again on the text it gets.
    const text = await p.app.vault.read(file);
    if (arrivedNote(text, format) === text) return;
    await p.app.vault.process(file, (cur) => arrivedNote(cur, format));
  } catch (e) {
    console.error("Better Cooking: could not settle the arrived note", path, e);
  }
}

/** `recipes` are all notes of the recipe folder, failure notes included. */
export async function reconcileJobs(p: BetterCookingPlugin, recipes: Recipe[]) {
  if (!p.settings.jobs.length) return;
  const now = Date.now();
  const r = settleJobs(
    p.settings.jobs,
    checkJobs(p.settings.jobs, recipes, keyOf, now, p.improve.proposals()),
    deviceId(p.app),
    now,
  );
  const failure = newlyReported(r.failedNow, reportedIds(p));
  if (failure.fresh.length) {
    try {
      p.app.saveLocalStorage(REPORTED_KEY, JSON.stringify(failure.reported));
    } catch {
      // A notice that comes twice is better than none.
    }
  }
  for (const j of failure.fresh)
    new Notice(j.error ? tr("importFailedNotice", { why: j.error }) : tr("importFailedNoReason"), 8000);
  for (const f of r.announce) {
    await settleArrived(p, f.recipe.path);
    new Notice(
      f.recipe.findings
        ? tr("recipeSuspicious", { title: f.recipe.title, what: findingsText(f.recipe.findings) })
        : tr("recipeArrived", { title: f.recipe.title }),
      f.recipe.findings ? 0 : 5000,
    );
    void cleanFailureChain(p, f.job);
  }
  if (JSON.stringify(r.pending) !== JSON.stringify(p.settings.jobs)) await p.save({ jobs: r.pending });
  // An improvement that never came: the first version is left as "teilweise" (ADR 0007).
  await p.improve.afterReconcile(r.pending);
}
