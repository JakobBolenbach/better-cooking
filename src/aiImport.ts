// Import with the user's own AI (issue #5): sends pasted text or the text of a page without recipe data to the
// configured AI, checks the answer (src/ai.ts) and writes the note itself, so it works without Git (issue #13).
// Runs only when the user submits a recipe. Writes only one new note and its cover image in the recipe folder.
import { requestUrl, type App } from "obsidian";
import {
  aiAnswer,
  aiRequest,
  findJsonObject,
  material,
  recipeFromAnswer,
  rejectsTemperature,
  type AiSettings,
} from "./ai";
import { imageModel, type PictureSettings } from "./aiImage";
import { chooseCover, startAiPicture } from "./ideaCover";
import { loadPage, saveRecipe, type Saved } from "./localImport";
import { findPreviewImage, pageText, type SchemaRecipe } from "./schemaorg";
import type { NoteFormat, NoteLang } from "./noteFormat";
import type { Recipe } from "./types";
import { TRANSLATE_INSTRUCTIONS, translationFromAnswer, translationMaterial } from "./translate";
import { feedbackPrompt, type FeedbackRequest } from "./feedback";
import { testOutcome, testPrecheck, testRequest, testUnreachable, type TestResult } from "./aiTest";
import type { KeyUse } from "./aiKeyBinding";
import { tr, type Lang } from "./i18n";
import { isPublicAddress } from "./network";
import { within } from "./timeLimit";
import { haveFromAnswer, haveInstructions, haveMaterial } from "./haveAi";
import { errorText } from "./failedText";
import { isSuggested } from "./readWay";
import {
  ideasFromAnswer,
  imageQueryOf,
  saveMaterial,
  SAVE_INSTRUCTIONS,
  SUGGEST_INSTRUCTIONS,
  suggestMaterial,
  type Idea,
} from "./suggestAi";

export interface AiSource {
  /** Address of a page; its HTML if it was already loaded. */
  url?: string;
  html?: string;
  /** Pasted recipe text. */
  text?: string;
}

export async function importWithAi(
  app: App,
  folder: string,
  ai: AiSettings,
  key: string | null,
  source: AiSource,
  extraProperties: [string, string][],
  format: NoteFormat,
): Promise<Saved | { status: "fehler"; message: string }> {
  const r = await recipeWithAi(ai, key, source, format);
  if ("error" in r) return { status: "fehler", message: r.error };
  return saveRecipe(app, folder, r.recipe, {
    source: source.url,
    coverUrl: r.coverUrl,
    extraProperties,
    format,
    fromText: !source.url,
    via: "ai",
  });
}

/** Asks the AI for the recipe in a page or pasted text, with the page's cover image address; or a message (`technical`: the AI could not be used). */
export async function recipeWithAi(
  ai: AiSettings,
  key: string | null,
  source: AiSource,
  format: NoteFormat,
  /** The user's feedback (#120): the AI then gets it and the recipe as it is now (src/feedback.ts); even a page with recipe data is read by the AI. */
  feedback?: FeedbackRequest,
): Promise<{ recipe: SchemaRecipe; coverUrl?: string } | { error: string; technical?: boolean }> {
  let html = source.html;
  let text = source.text;
  if (source.url) {
    if (html === undefined) {
      const page = await loadPage(source.url);
      if ("error" in page) return { error: page.error };
      html = page.html;
    }
    text = pageText(html);
  }
  // With feedback the text (or nothing, if the note's own recipe is all there is) goes into the marked blocks of src/feedback.ts.
  const { system, content } = feedback
    ? feedbackPrompt(text, feedback, source.url)
    : { system: undefined, content: material(text ?? "", source.url) };

  const answer = await ask(ai, key, content, system);
  // `technical`: the AI itself failed (key, limit, connection), as opposed to "no recipe in it".
  if (!answer.ok) return { error: answer.message, technical: true };
  const r = recipeFromAnswer(answer.text, source.url, format.lang);
  if ("error" in r) return r;
  return { recipe: r.recipe, coverUrl: source.url && html ? findPreviewImage(html, source.url) : undefined };
}

type Sent = { status: number; json: unknown } | { failed: string; late?: true };

/** Address and model that refused `temperature: 0` in this session (#211): in memory only, gone after a restart. */
const noTemperature = new Set<string>();
const modelKey = (ai: AiSettings) => `${ai.endpoint.trim()}\n${ai.model.trim()}`;

/** Whether a request to this address and model may carry `temperature: 0` (false for one that refused it in this session). */
export const temperatureAllowed = (ai: AiSettings): boolean => !noTemperature.has(modelKey(ai));

/** The model refused `temperature` in an answer: later requests in this session go without it (for a request that is not sent twice, such as a receipt picture). */
export const rememberNoTemperature = (ai: AiSettings): void => void noTemperature.add(modelKey(ai));

/** Sends one request through Obsidian; status and JSON body (null: none), or the reason it did not arrive. An
 * OpenAI-compatible model that refuses `temperature: 0` gets the request once more without it, and later requests in
 * this session go without it at once (#211). The retry is the same request to the same address with the same key. */
export async function sendAi(
  ai: AiSettings,
  build: (withTemperature: boolean) => ReturnType<typeof aiRequest>,
  ms = aiTimeLimit(ai),
): Promise<Sent> {
  const known = noTemperature.has(modelKey(ai));
  const first = await sendOnce(build(!known), ms);
  if (known || ai.provider !== "openai" || "failed" in first || !rejectsTemperature(first.status, first.json))
    return first;
  const second = await sendOnce(build(false), ms);
  if (!("failed" in second) && !rejectsTemperature(second.status, second.json)) noTemperature.add(modelKey(ai));
  return second;
}

/** How long one request to the AI may take before it counts as failed (#589): long enough for a model reading pictures of
 * a receipt over a slow line. A model on the user's own computer or network (Ollama, LM Studio) may be much slower, so
 * a local or private address gets more time. The connection test is short. `requestUrl` cannot be cancelled. */
export const AI_TIME_LIMIT_MS = 180_000;
export const AI_LOCAL_TIME_LIMIT_MS = 900_000;
export const AI_TEST_TIME_LIMIT_MS = 30_000;

/** The time limit for one request to this AI: longer for an address on the user's own computer or network. */
export function aiTimeLimit(ai: Pick<AiSettings, "endpoint">): number {
  return ai.endpoint.trim() && !isPublicAddress(ai.endpoint.trim()) ? AI_LOCAL_TIME_LIMIT_MS : AI_TIME_LIMIT_MS;
}

/** The message of a request that hit its time limit: it may still run (and count) at the provider. */
export const lateMessage = (ms: number) => tr("aiTimeLimit", { min: Math.round(ms / 60_000) });

/** One request, or `failed` with `late` after `ms` (the answer that comes later is ignored). */
export async function sendOnce(request: ReturnType<typeof aiRequest>, ms: number): Promise<Sent> {
  return (await within(sendRaw(request), ms)) ?? { failed: lateMessage(ms), late: true };
}

async function sendRaw(request: ReturnType<typeof aiRequest>): Promise<Sent> {
  try {
    const res = await requestUrl(request);
    let json: unknown = null;
    try {
      json = res.json;
    } catch {
      /* no JSON body */
    }
    return { status: res.status, json };
  } catch (e) {
    return { failed: e instanceof Error ? e.message : "" };
  }
}

/** Sends one request to the AI; the answer's text or a message in the UI language. */
async function ask(ai: AiSettings, key: string | null, content: string, system?: string) {
  const r = await sendAi(ai, (t) => aiRequest(ai, key, content, system, undefined, t));
  if ("failed" in r)
    return { ok: false as const, message: r.late ? r.failed : tr("noConnection", { error: errorText(r.failed, 80) }) };
  return aiAnswer(ai.provider, r.status, r.json);
}

/** The connection test (#197): one tiny request through the same path as an import, only on the user's click. */
export async function testConnection(
  ai: AiSettings,
  use: KeyUse,
  needsKey: boolean,
  provider: string,
): Promise<TestResult> {
  const missing = testPrecheck(ai, use, needsKey, provider);
  if (missing) return missing;
  const r = await sendAi(ai, (t) => testRequest(ai, use.key, t), AI_TEST_TIME_LIMIT_MS);
  if ("failed" in r)
    return r.late
      ? { ...testUnreachable(""), message: tr("aiTestTimeLimit", { s: AI_TEST_TIME_LIMIT_MS / 1000 }) }
      : testUnreachable(r.failed);
  return testOutcome(ai.provider, r.status, r.json);
}

/** Translates a recipe into `language` as a new note linked to the original (issue #10). */
export async function translateWithAi(
  app: App,
  folder: string,
  ai: AiSettings,
  key: string | null,
  original: Recipe,
  language: string,
  extraProperties: [string, string][],
  format: NoteFormat,
): Promise<Saved | { status: "fehler"; message: string }> {
  const answer = await ask(ai, key, translationMaterial(original, language), TRANSLATE_INSTRUCTIONS);
  if (!answer.ok) return { status: "fehler", message: answer.message };
  const t = translationFromAnswer(answer.text, original);
  if ("error" in t) return { status: "fehler", message: t.error };
  return saveRecipe(app, folder, t.recipe, {
    source: original.source,
    image: original.image,
    // The credit goes with the picture (CC BY needs the author, an AI picture its mark).
    coverCredit: original.coverCredit ? `> ${original.coverCredit}` : undefined,
    extraProperties,
    format,
    translationOf: original.name,
    language: language.trim(),
    via: isSuggested(original) ? "suggested" : "ai",
  });
}

/** "What can I cook?" (#249): the ingredients on hand named in a typed or dictated text, read by the own AI. Only on a click. */
export async function haveWithAi(
  ai: AiSettings,
  key: string | null,
  text: string,
  lang: Lang,
): Promise<{ ok: true; items: string[] } | { ok: false; message: string }> {
  const answer = await ask(ai, key, haveMaterial(text), haveInstructions(lang));
  if (!answer.ok) return answer;
  const r = haveFromAnswer(answer.text);
  return "error" in r ? { ok: false, message: r.error } : { ok: true, items: r.items };
}

/** "What can I cook?" (#249): recipe ideas for the ingredients on hand, without the titles in `given`. Only on a click. */
export async function suggestWithAi(
  ai: AiSettings,
  key: string | null,
  items: string[],
  lang: NoteLang,
  given: string[],
): Promise<{ ok: true; ideas: Idea[] } | { ok: false; message: string }> {
  const answer = await ask(ai, key, suggestMaterial(items, lang, given), SUGGEST_INSTRUCTIONS);
  if (!answer.ok) return answer;
  const r = ideasFromAnswer(answer.text, items, given);
  return "error" in r ? { ok: false, message: r.error } : { ok: true, ideas: r.ideas };
}

/**
 * Asks the AI for the full recipe of one idea and saves it as a new note: no source address, `suggested` (ADR 0008). With
 * `pictures` the note gets a cover (ADR 0013): the own AI's picture request starts together with the text request, and
 * the picture (or a photo, or the illustration) is written with the note, no second write. `notice`: what to tell the
 * user besides the saving (the AI could not make the picture).
 */
export async function saveIdeaWithAi(
  app: App,
  folder: string,
  ai: AiSettings,
  key: string | null,
  idea: Idea,
  extraProperties: [string, string][],
  format: NoteFormat,
  pictures?: PictureSettings,
): Promise<(Saved & { notice?: string }) | { status: "fehler"; message: string }> {
  const picture = pictures && startAiPicture(ai, key, pictures, idea);
  const answer = await ask(ai, key, saveMaterial(idea, format.lang), SAVE_INSTRUCTIONS);
  if (!answer.ok) return { status: "fehler", message: answer.message };
  const r = recipeFromAnswer(answer.text, undefined, format.lang);
  if ("error" in r) return { status: "fehler", message: r.error };
  // An invented recipe must be one to cook: both parts. No author (the AI is none), no link, no image from the answer.
  if (!r.recipe.ingredients.length || !r.recipe.steps.length)
    return { status: "fehler", message: tr("cookIdeaIncomplete") };
  const recipe = { ...r.recipe, author: undefined, images: [] };
  const base = { extraProperties, format, via: "suggested" as const };
  if (!pictures) return saveRecipe(app, folder, recipe, base);
  const { cover, notice } = await chooseCover({
    lang: format.lang,
    settings: pictures,
    model: imageModel(ai, pictures.model),
    ai: picture,
    query: imageQueryOf(findJsonObject(answer.text), idea),
    recipe,
  });
  const saved = await saveRecipe(app, folder, recipe, { ...base, coverFile: cover.file, coverCredit: cover.credit });
  return { ...saved, notice };
}
