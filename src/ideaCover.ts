// The cover picture of a recipe saved from an AI idea (ADR 0013, #267), only on the user's click on "Save as recipe".
// In this order: a picture the user's own AI makes (only if its provider has an images endpoint and the user agreed to
// the cost; started together with the recipe text request), else a freely licensed photo from Openverse (one English
// search term, with the credit written into the note), else the built-in illustration of the dish's kind. The result
// is passed to saveRecipe as `coverFile`, so the note and its picture are written once. Never a photo from a recipe
// website. Network calls in this file; the decisions are pure functions in src/aiImage.ts, src/openverse.ts and
// src/dishArt.ts. Tests in tests/ideaCover.test.ts with the requests mocked.
import { requestUrl } from "obsidian";
import type { AiSettings } from "./ai";
import { imageFromAnswer, imageModel, imagePrompt, imageRequest, imageSupport, type PictureSettings } from "./aiImage";
import { coverCredit, type CoverOrigin } from "./coverCredit";
import { dishCategory } from "./dishCategory";
import { dishCover } from "./dishArt";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import { imageFile, type ImageFile } from "./imageType";
import type { NoteLang } from "./noteFormat";
import { choosePhoto, openverseRequest, type Photo } from "./openverse";
import { isPublicAddress } from "./network";

/** How long the picture steps may take: the AI's picture (started with the text request), and the photo search with its download. */
export const AI_PICTURE_MS = 90_000;
export const PHOTO_MS = 20_000;

/** The promise's value, or undefined after `ms` (the request is left to finish by itself): a slow picture never holds the recipe back. */
async function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: number | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(() => resolve(undefined), ms);
  });
  try {
    return await Promise.race([p, late]);
  } finally {
    window.clearTimeout(timer);
  }
}

export type Cover = { file: { extension: string; data: ArrayBuffer }; origin: CoverOrigin; credit: string };
export type AiPicture = { file: ImageFile } | { error: string };

/** Starts the AI's picture request; undefined when the provider has none or the user did not agree. Never throws. */
export function startAiPicture(
  ai: AiSettings,
  key: string | null,
  s: PictureSettings,
  dish: { title: string; description: string },
): Promise<AiPicture> | undefined {
  if (!s.useAi || !imageSupport(ai)) return undefined;
  const request = imageRequest(ai, key, imageModel(ai, s.model), imagePrompt(dish));
  return requestUrl(request).then(
    (res) => {
      let json: unknown = null;
      try {
        json = res.json;
      } catch {
        /* no JSON body */
      }
      return imageFromAnswer(ai, res.status, json);
    },
    (e: unknown) => ({ error: tr("noConnection", { error: errorText(e, 80) }) }),
  );
}

/** Downloads one image the answer of Openverse names: public https address only, the real type checked. */
async function download(url: string | undefined): Promise<ImageFile | undefined> {
  if (!url || !isPublicAddress(url)) return undefined;
  try {
    const res = await requestUrl({ url, method: "GET", throw: false });
    return res.status < 400 ? imageFile(res.arrayBuffer) : undefined;
  } catch {
    return undefined;
  }
}

/** A photo for the search term from Openverse and its credit data; undefined if nothing suitable (or no connection). */
export async function findPhoto(query: string): Promise<{ file: ImageFile; photo: Photo } | undefined> {
  if (query.trim().length < 3) return undefined;
  try {
    const res = await requestUrl(openverseRequest(query));
    if (res.status !== 200) return undefined;
    const photo = choosePhoto(res.json, query);
    if (!photo) return undefined;
    const file = (await download(photo.url)) ?? (await download(photo.thumbnail));
    return file ? { file, photo } : undefined;
  } catch {
    return undefined;
  }
}

/** The cover: the AI's picture if it worked, else a photo, else the illustration; and what to tell the user if the AI failed. */
export async function chooseCover(o: {
  lang: NoteLang;
  settings: PictureSettings;
  model: string;
  ai: Promise<AiPicture> | undefined;
  query: string;
  recipe: { title: string; category?: string; ingredients: readonly string[] };
}): Promise<{ cover: Cover; notice?: string }> {
  const waited = o.ai ? await within(o.ai, AI_PICTURE_MS) : undefined;
  const made = o.ai ? (waited ?? { error: tr("picErrTimeout") }) : undefined;
  if (made && "file" in made) {
    const origin: CoverOrigin = { kind: "ai", model: o.model };
    return { cover: { file: made.file, origin, credit: coverCredit(origin, o.lang) } };
  }
  const notice = made ? tr("picAiFailed", { reason: made.error }) : undefined;
  const found = o.settings.photos ? await within(findPhoto(o.query), PHOTO_MS) : undefined;
  if (found) {
    const origin: CoverOrigin = { kind: "photo", photo: found.photo };
    return { cover: { file: found.file, origin, credit: coverCredit(origin, o.lang) }, notice };
  }
  const origin: CoverOrigin = { kind: "drawing" };
  return { cover: { file: dishCover(dishCategory(o.recipe)), origin, credit: coverCredit(origin, o.lang) }, notice };
}
