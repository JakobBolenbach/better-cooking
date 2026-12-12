// A picture for a recipe from the user's own AI (ADR 0013, #267): the images endpoint of a provider that has one
// (OpenAI, Google Gemini through its OpenAI-compatible layer), at the same address and with the same key as the text
// requests, only on the user's click, started together with the recipe text. Pure functions: capability, prompt, request
// and answer; the request itself goes through src/ideaCover.ts. The answer is untrusted: only a base64 field is read and
// the bytes must really be a known image type (src/imageType.ts). Tests in tests/aiImage.test.ts.
import { aiError, endpointOf, type AiSettings } from "./ai";
import { keyOrigin } from "./aiKeyBinding";
import { detectPreset, type ImageSupport } from "./aiPresets";
import { cleanName } from "./ingredientNames";
import { tr } from "./i18n";
import { fromBase64, imageFile, type ImageFile } from "./imageType";

/** The setting "Pictures from your AI": `ask` (the default) asks once about the cost, then it is `on` or `off`. */
export const AI_PICTURES = ["ask", "on", "off"] as const;
export type AiPictures = (typeof AI_PICTURES)[number];

/** What the settings say about pictures (src/settings.ts: `aiPictures`, `aiImageModel`, `findPhotos`). */
export interface PictureSettings {
  /** The user agreed to pictures from the own AI (and the provider has an images endpoint). */
  useAi: boolean;
  /** The setting "Image model"; empty: the preset's own. */
  model: string;
  /** Openverse photos may be searched. */
  photos: boolean;
}

/** The saved picture settings; `aiPicturesFor` is the origin of the address they were given for (like the AI key's binding). */
export interface PictureState {
  aiPictures: AiPictures;
  aiImageModel: string;
  aiPicturesFor: string;
}

/**
 * The consent and the image model that count now: they were given for one provider's price and images endpoint, so they
 * only hold while the address is still that one (whatever way it changed: preset, address field, sync from a device).
 */
export function pictureChoice(ai: AiSettings, s: PictureState): { mode: AiPictures; model: string } {
  const bound = !!s.aiPicturesFor && s.aiPicturesFor === keyOrigin(ai);
  return bound ? { mode: s.aiPictures, model: s.aiImageModel } : { mode: "ask", model: "" };
}

/** What to save when the user changes the consent or the image model: the choice that counts now, changed, bound to the address. */
export function pictureWrite(
  ai: AiSettings,
  s: PictureState,
  change: Partial<Pick<PictureState, "aiPictures" | "aiImageModel">>,
): PictureState {
  const now = pictureChoice(ai, s);
  return { aiPictures: now.mode, aiImageModel: now.model, ...change, aiPicturesFor: keyOrigin(ai) };
}

/** What to save when the user answers the cost question: the answer, bound to the address (the old provider's model does not carry over). */
export function pictureAnswer(ai: AiSettings, s: PictureState, on: boolean): PictureState {
  return pictureWrite(ai, s, { aiPictures: on ? "on" : "off" });
}

/** What the saved settings and the provider make of it: pictures from the own AI only if the user agreed and the provider can. */
export function pictureSettings(ai: AiSettings, s: PictureState & { findPhotos: boolean }): PictureSettings {
  const { mode, model } = pictureChoice(ai, s);
  return { useAi: mode === "on" && !!imageSupport(ai), model, photos: s.findPhotos };
}

/** The cost question is due: the provider can make pictures and the user has not answered yet. Its text names the price. */
export function pictureQuestion(ai: AiSettings, mode: AiPictures): { min: number; max: number } | undefined {
  const support = mode === "ask" ? imageSupport(ai) : undefined;
  return support && { min: support.cents[0], max: support.cents[1] };
}

/** The price of the cost question as words: one number, or "min to max". */
export const priceText = (due: { min: number; max: number }): string =>
  due.min === due.max ? String(due.min) : tr("picPriceRange", { min: due.min, max: due.max });

/** The picture's size on OpenAI: landscape, the shape of a recipe card's cover. */
const OPENAI_SIZE = "1536x1024";

/** What the provider at this address can do for pictures; undefined: it cannot (Anthropic, Groq, Mistral, a local model …). */
export const imageSupport = (ai: AiSettings): ImageSupport | undefined => detectPreset(ai.provider, ai.endpoint).image;

/** The model to ask: the setting "Image model" if set, else the preset's suggestion. */
export const imageModel = (ai: AiSettings, setting: string): string => setting.trim() || imageSupport(ai)?.model || "";

/** What the picture shows: the finished dish as described, served, in natural light, without text or people. */
export function imagePrompt(dish: { title: string; description?: string }): string {
  const about = cleanName(dish.description, 200);
  return [
    `A photo of the finished dish "${cleanName(dish.title, 80)}"${about ? `: ${about}` : ""}.`,
    "The dish is served on a plate or in a bowl, seen from slightly above, on a table in natural daylight.",
    "Appetizing and realistic, landscape format. No text, no letters, no people, no hands, no logo.",
  ].join(" ");
}

/** The request to `{address}/images/generations`; the same address and key as the text requests. */
export function imageRequest(ai: AiSettings, key: string | null, model: string, prompt: string) {
  const style = imageSupport(ai)?.style ?? "openai";
  const body =
    style === "gemini"
      ? { model, prompt, n: 1, response_format: "b64_json" }
      : { model, prompt, n: 1, size: OPENAI_SIZE, quality: "low", output_format: "jpeg" };
  return {
    url: `${endpointOf(ai)}/images/generations`,
    method: "POST",
    contentType: "application/json",
    headers: (key ? { Authorization: `Bearer ${key.trim()}` } : {}) as Record<string, string>,
    body: JSON.stringify(body),
    throw: false,
  };
}

/** What a failed answer means for pictures; Gemini's pictures need a paid key, a hint the text requests never need. */
function failure(ai: AiSettings, status: number, json: unknown): string {
  const { kind, detail } = aiError(status, json);
  if (kind === "key") return tr("picErrKey");
  if (kind === "limit") return tr(imageSupport(ai)?.style === "gemini" ? "picErrPaid" : "picErrLimit");
  if (kind === "model") return tr("picErrModel");
  if (kind === "address") return tr("picErrAddress");
  return detail ? tr("picErrDetail", { detail }) : tr("picErrHttp", { status });
}

/** The picture of an answer (bytes of a really known image type, not too big), or a message in the UI language. */
export function imageFromAnswer(
  ai: AiSettings,
  status: number,
  json: unknown,
): { file: ImageFile } | { error: string } {
  if (status < 200 || status >= 300) return { error: failure(ai, status, json) };
  const data = json && typeof json === "object" ? (json as { data?: unknown }).data : undefined;
  const first: unknown = Array.isArray(data) ? (data as unknown[])[0] : undefined;
  const b64 = first && typeof first === "object" ? (first as { b64_json?: unknown }).b64_json : undefined;
  const bytes = typeof b64 === "string" ? fromBase64(b64) : undefined;
  const file = bytes && imageFile(bytes);
  return file ? { file } : { error: tr("picErrBad") };
}
