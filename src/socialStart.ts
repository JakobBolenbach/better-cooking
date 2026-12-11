// The start of a social media import in the plugin (issue #87, ADR 0005): which way the link takes (src/socialFlow.ts),
// the local reading (src/socialImport.ts) and what comes of it for the caller. For a first version (#133, ADR 0007) it
// also reserves the improvement job before the note is written, sends it afterwards, and closes the note if that fails.
// Depends on Obsidian through the plugin.
import type { AiSettings } from "./ai";
import { Notice } from "obsidian";
import type BetterCookingPlugin from "./main";
import type { Detection } from "./source";
import type { NoteFormat } from "./noteFormat";
import { processorName, type ActiveProcessor } from "./processor";
import { newJobId } from "./processorRequest";
import type { ImportResult, LocalMiss } from "./types";
import { failStart, reserve, sendReserved, startOnNote } from "./improveStart";
import { noticeWithAction } from "./notice";
import { readPageLocally } from "./extraProperties";
import { savedMessage, type Saved } from "./localImport";
import { fallbackAfter } from "./socialFlow";
import { localMiss } from "./socialOutcome";
import { importSocial } from "./socialImport";
import { tr } from "./i18n";
import { errorText } from "./failedText";

/**
 * Social media link (src/socialFlow.ts): the plugin reads the post itself unless Claude or GitHub were chosen on
 * purpose and "Erste Fassung sofort" is off. Gives the final answer (`done`), or the processor that takes over (with
 * the local reason after a failed reading, #156), or undefined for anything that is no social media link.
 */
/** The own AI of the social media import: address and key of one AI (src/aiService.ts `use`). */
const useAi = (u: { ai: AiSettings; key: string | null }) => ({ settings: u.ai, key: u.key });

/** The AI of the click (src/aiService.ts `target`), fixed before the import awaited anything. */
type Target = ReturnType<BetterCookingPlugin["aiService"]["target"]>;

export async function importSocialPost(
  p: BetterCookingPlugin,
  e: Detection,
  info: ReturnType<BetterCookingPlugin["processorInfo"]>,
  format: NoteFormat,
  recipes: { source?: string }[],
  /** The folder the import resolved before it read anything (`writeFolder`), so a layout that turns during the network read changes nothing. */
  folder: string,
  /** The AI the user chose for this click; used only for a route that reads with the own AI. */
  ai: Target,
): Promise<
  { done: ImportResult } | { processor: ActiveProcessor | null; local?: LocalMiss & { detail?: string } } | undefined
> {
  const route = info.route(e.kind);
  if (!route) return undefined;
  if (route.via === "facebook") return { done: { ok: false, message: tr("socialFacebook") } };
  if (route.via === "processor") return { processor: route.processor };
  if (route.ai && !ai.ok) return { done: { ok: false, message: ai.message } };
  // Only a route with a rule for a first version has a job for it.
  const processor = route.run ? route.fallback : null;
  const job = processor ? newJobId() : undefined;
  let reserved: string | undefined;
  try {
    const r = await importSocial(
      {
        app: p.app,
        folder,
        format,
        extraProperties: p.extraProperties(format),
        ai: route.ai && ai.ok ? useAi(ai.u) : undefined,
        recipes,
        followLinks: readPageLocally(p.settings.readWebsitesLocally, !!info.active),
        fallback: !!route.fallback,
        run: route.run,
        job,
        reserve: async (id) => {
          if (!processor) return;
          await reserve(p, { e, input: e.url ?? "", processor, id });
          reserved = id;
        },
      },
      e,
    );
    if (!r.ok) {
      const next = fallbackAfter(route.fallback, r.why, route.chosen);
      return next ? { processor: next, local: { ...localMiss(r.why, !!route.run), detail: r.detail } } : { done: r };
    }
    if (r.firstVersion && job && processor)
      return { done: await startImprovement(p, e, r.saved, { job, processor, format }) };
    // A cover address is remembered for "Fetch again", which only works for recipe websites.
    if (r.how === "website") await p.rememberCover(r.saved.path, r.saved.coverUrl);
    const message = r.how === "rules" ? tr("savedFromText", { title: r.saved.title }) : savedMessage(r.saved);
    return { done: { ok: true, message } };
  } catch (err) {
    // Reserved, then something threw (the note could not be written, the request): nobody will improve the note.
    if (reserved) await failStart(p, reserved, format, errorText(err, 80));
    throw err;
  }
}

/**
 * The first version is written; now the improvement job is sent with the ID that the note carries. If the request
 * fails, nobody improves the note: it is closed at once (src/improve.ts `closeUnimproved`) and the job stays as a failed one
 * (#171: the recipe page says so with "Retry"), the answer is a warning, and a notice offers "Retry" as well.
 */
async function startImprovement(
  p: BetterCookingPlugin,
  e: Detection,
  saved: Saved,
  o: { job: string; processor: "claude" | "github"; format: NoteFormat },
): Promise<ImportResult> {
  const processor = processorName(o.processor);
  const sent = await sendReserved(p, {
    e,
    input: e.url ?? "",
    processor: o.processor,
    format: o.format,
    id: o.job,
    path: saved.path,
  });
  if (sent.unsure) return { ok: true, warning: true, message: sent.message };
  if (sent.ok) return { ok: true, message: tr("firstVersionSaved", { title: saved.title, processor }) };
  // The dialog gets the message; the notice only offers the retry.
  noticeWithAction(
    tr("improveRetryAsk", { processor }),
    {
      label: tr("retry"),
      run: () => void retryStart(p, e, saved, o).catch(() => new Notice(tr("improveRetryFailed"))),
    },
    15000,
  );
  return {
    ok: true,
    warning: true,
    message: tr("firstVersionNoJob", { title: saved.title, processor, why: sent.message }),
  };
}

/**
 * "Retry" in the notice after a failed start: a new run with a new job ID on the note, with the common start (it is
 * bound by compare-and-set on the ID it carries; if it was changed meanwhile nothing is started).
 */
async function retryStart(
  p: BetterCookingPlugin,
  e: Detection,
  saved: Saved,
  o: { job: string; processor: "claude" | "github"; format: NoteFormat },
) {
  const file = p.app.vault.getFileByPath(saved.path);
  if (!file) return void new Notice(tr("improveRetryChanged"));
  const r = await startOnNote(p, {
    file,
    expected: o.job,
    // The failed run stays as a failed job (#171); the new one replaces it.
    earlier: p.settings.jobs.find((j) => j.id === o.job && j.improve),
    e,
    input: e.url ?? "",
    processor: o.processor,
    format: o.format,
  });
  new Notice(r.message, 8000);
}
