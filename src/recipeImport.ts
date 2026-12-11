// Starting a new recipe: reads a recipe website itself, asks the own AI, or sends a job to Claude or GitHub; also the
// translation with the own AI and the job request. Called by the plugin (src/main.ts), which keeps the methods.
import { Notice } from "obsidian";
import type BetterCookingPlugin from "./main";
import { importLocally, savedMessage } from "./localImport";
import { readPageLocally } from "./extraProperties";
import { detectSource, type Detection } from "./source";
import type { ImportResult, LocalMiss, Recipe } from "./types";
import { CLAUDE_TOKEN_ID, GITHUB_TOKEN_ID, noRecipeDataMessage } from "./processor";
import { pictureSettings } from "./aiImage";
import { importWithAi, saveIdeaWithAi, translateWithAi } from "./aiImport";
import type { Idea } from "./suggestAi";
import { startJob } from "./jobStart";
import { upsertJob } from "./improveJobs";
import { importSocialPost } from "./socialStart";
import { sentJob } from "./socialOutcome";
import { importPastedText } from "./pastedText";
import { deviceId } from "./importSyncService";
import { tr } from "./i18n";

/** The answer of a job request: `job` is the ID of the new job. */
export type SentJob = { ok: boolean; warning?: boolean; message?: string; job?: string; unsure?: true };

/** Translates a recipe note with the AI the user chose for it (`aiId`) into a new note; returns its path. */
export async function translateRecipe(
  p: BetterCookingPlugin,
  original: Recipe,
  language: string,
  aiId: string | undefined,
): Promise<{ ok: boolean; message?: string; path?: string }> {
  // The AI is fixed at the click, before anything is awaited.
  const t = p.aiService.target(aiId);
  if (!t.ok) return { ok: false, message: t.message };
  const u = t.u;
  const format = p.noteFormat();
  const folder = await p.writeFolder();
  const r = await translateWithAi(p.app, folder, u.ai, u.key, original, language, p.extraProperties(format), format);
  if (r.status === "fehler") return { ok: false, message: r.message };
  new Notice(tr("translated", { title: r.title }));
  return { ok: true, path: r.path };
}

/** One idea is saved at a time (a second click, or the section left and opened again, must not write the note twice). */
let savingIdea = false;

/** Saves a recipe idea of the AI the user chose (`aiId`) as a new recipe note (#249); returns its path and what to tell the user. */
export async function saveIdea(
  p: BetterCookingPlugin,
  idea: Idea,
  aiId: string | undefined,
): Promise<{ ok: boolean; message?: string; path?: string }> {
  if (savingIdea) return { ok: false, message: tr("cookIdeaBusy") };
  // The text and the cover picture of one click come from the same AI (ADR 0022 decision 2), fixed at the click, before any await.
  const t = p.aiService.target(aiId);
  if (!t.ok) return { ok: false, message: t.message };
  const u = t.u;
  const pictures = pictureSettings(u.ai, p.aiService.pictures(u.id));
  savingIdea = true;
  try {
    const format = p.noteFormat();
    const folder = await p.writeFolder();
    const r = await saveIdeaWithAi(p.app, folder, u.ai, u.key, idea, p.extraProperties(format), format, pictures);
    if (r.status === "fehler") return { ok: false, message: r.message };
    const saved = r.state === "fertig" ? tr("cookIdeaSaved", { title: r.title }) : savedMessage(r);
    const message = r.notice ? `${saved} ${r.notice}` : saved;
    new Notice(message);
    return { ok: true, message, path: r.path };
  } finally {
    savingIdea = false;
  }
}

/**
 * Starts a new recipe on the user's click. `aiId` is the AI the user chose for the action (kind `import`), or undefined (no
 * choice was offered). It is fixed here, before anything is awaited, and used only where the own AI reads: a chosen AI that is
 * gone or not ready then stops that step with a message and sends nothing, never another AI (ADR 0022 decision 6).
 */
export async function importRecipe(
  p: BetterCookingPlugin,
  input: string,
  recipes: { source?: string }[],
  aiId: string | undefined,
): Promise<ImportResult> {
  const t = p.aiService.target(aiId);
  const e = detectSource(input);
  if (e.kind === "leer") return { ok: false, message: tr("pasteLinkOrRecipe") };
  const info = p.processorInfo();
  let { active: processor } = info;
  const { ready, status } = info;
  const format = p.noteFormat();
  const folder = await p.writeFolder();
  const social = await importSocialPost(p, e, info, format, recipes, folder, t);
  if (social && "done" in social) return social.done;
  let local: (LocalMiss & { detail?: string }) | undefined;
  if (social) {
    processor = social.processor;
    local = social.local;
  }
  let html: string | undefined;
  // Read recipe websites directly (schema.org, no AI), unless the setting prefers the processor;
  // without recipe data the page goes to the processor.
  if (e.kind === "webseite" && e.url && readPageLocally(p.settings.readWebsitesLocally, !!processor)) {
    const l = await importLocally(p.app, folder, e.url, p.extraProperties(format), format);
    if (l.status === "gespeichert") {
      await p.rememberCover(l.path, l.coverUrl);
      return { ok: true, message: savedMessage(l) };
    }
    if (!processor)
      return {
        ok: false,
        message: l.status === "fehler" ? l.message : noRecipeDataMessage(p.settings.processor, ready),
      };
    if (l.status === "keinSchema") html = l.html;
  }
  const pasted = await importPastedText(
    { app: p.app, folder, extraProperties: p.extraProperties(format), format },
    e,
    input,
    processor,
  );
  if (pasted) return pasted;
  if (processor === "ai") {
    const source = e.kind === "text" ? { text: input } : { url: e.url, html };
    if (!t.ok) return { ok: false, message: t.message };
    const r = await importWithAi(p.app, folder, t.u.ai, t.u.key, source, p.extraProperties(format), format);
    if (r.status === "fehler") return { ok: false, message: r.message };
    await p.rememberCover(r.path, r.coverUrl);
    return { ok: true, message: savedMessage(r) };
  }
  if (!processor) return { ok: false, message: status.long };
  return sendJob(p, e, input, processor, local);
}

/** Sends a job to Claude or GitHub and remembers it until its note arrives. */
export async function sendJob(
  p: BetterCookingPlugin,
  e: Detection,
  input: string,
  processor: "claude" | "github",
  local?: LocalMiss & { detail?: string },
  improve?: { id?: string; feedback?: string },
): Promise<SentJob> {
  const token = p.secret(processor === "claude" ? CLAUDE_TOKEN_ID : GITHUB_TOKEN_ID);
  const r = await startJob(
    {
      processor,
      routine: p.settings.routine,
      repo: p.settings.repo,
      token: token ?? "",
      device: deviceId(p.app),
    },
    e,
    input,
    improve,
  );
  if (!r.ok) return r;
  // A job after a failed local reading (src/socialFlow.ts, fallbackAfter): the dialog and the card say why (#156).
  const sent = sentJob(r, local);
  await p.save({ jobs: upsertJob(p.settings.jobs, sent.job) });
  return sent.answer;
}
