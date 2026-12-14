// Settings saved by versions up to 0.2.1 use German keys (ADR 0004). This maps them to the current keys,
// so existing installations keep their folder, processor, routine, repo and open jobs.
// Pure function without Obsidian, tested in tests/migrate.test.ts.

import type { Job, JobErrorKey } from "./types";
import type { Settings } from "./settings";
import type { ListRecipes, RecipeRecord } from "./listRecipes";
import { AI_PICTURES, type AiPictures } from "./aiImage";
import { MAIN_ID, NO_FLAT_AI, cleanAiProfiles, flatSetUp, profileFromFlat, type FlatAi } from "./aiProfiles";
import { DEFAULT_SHOP_SETTINGS } from "./shopPrices";
import { isSafeKey, hasOwn } from "./ownKeys";
import { LANGUAGE_SETTINGS, NOTE_LANG_SETTINGS, type LanguageSetting, type NoteLangSetting } from "./i18n";

const SETTINGS_KEYS: Record<string, keyof Settings> = {
  ordner: "folder",
  modus: "mode",
  beimStartOeffnen: "openOnStartup",
  liste: "list",
  weg: "processor",
  lokalZuerst: "readWebsitesLocally",
  zusatz: "extraProperties",
  auftraege: "jobs",
};

const JOB_KEYS: Record<string, keyof Job> = {
  eingabe: "input",
  art: "kind",
  schluessel: "key",
  seit: "since",
  weg: "processor",
  sitzung: "session",
  fehler: "error",
};

/**
 * Texts of known errors as earlier versions stored them (0.2.1 German, 0.3 to 0.5 English or German).
 * They become an error key, so they are shown in the interface language.
 */
const LEGACY_ERRORS: [RegExp, JobErrorKey][] = [
  [/^Nach \d+ Minuten kein Rezept angekommen\. Warum, steht im Lauf; sonst Sync prüfen\.$/, "noRecipeArrived"],
  [/^No recipe arrived after \d+ minutes\. The run shows why; otherwise check the sync\.$/, "noRecipeArrived"],
];

function legacyError(job: Record<string, unknown>): Record<string, unknown> {
  const key =
    typeof job.error === "string" ? LEGACY_ERRORS.find(([re]) => re.test(job.error as string))?.[1] : undefined;
  if (!key) return job;
  const { error: _text, ...rest } = job;
  return { ...rest, errorKey: key };
}

/** `retryOf` of a job as `{ job: string, note?: string }[]`; anything else (a foreign or damaged data.json) is dropped. */
function cleanRetryOf(job: Record<string, unknown>): Record<string, unknown> {
  if (!("retryOf" in job)) return job;
  const { retryOf, ...rest } = job;
  const ok = (Array.isArray(retryOf) ? retryOf : []).flatMap((o: unknown) =>
    isObject(o) && typeof o.job === "string" && o.job
      ? [{ job: o.job, ...(typeof o.note === "string" && o.note ? { note: o.note } : {}) }]
      : [],
  );
  return ok.length ? { ...rest, retryOf: ok } : rest;
}

/** `local` of a job (#156): `{ why, instant? }` with a known reason; anything else is dropped. */
function cleanLocal(job: Record<string, unknown>): Record<string, unknown> {
  if (!("local" in job)) return job;
  const { local, ...rest } = job;
  const ok = isObject(local) && ["unreadable", "noRecipe", "network"].includes(String(local.why));
  return ok ? { ...rest, local: { why: local.why, ...(local.instant === true ? { instant: true } : {}) } } : rest;
}

/** `note` of a job (#171): the path of its note, a string; anything else (data.json is edited and synced) is dropped. */
function cleanNote(job: Record<string, unknown>): Record<string, unknown> {
  if (!("note" in job) || (typeof job.note === "string" && job.note)) return job;
  const { note: _dropped, ...rest } = job;
  return rest;
}

function renameKeys(o: Record<string, unknown>, keys: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (!isSafeKey(k)) continue;
    const neu = keys[k] ?? k;
    // A current key wins over an old one, should both be present.
    if (neu !== k && hasOwn(o, neu)) continue;
    out[neu] = v;
  }
  return out;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Remembered cover addresses: only plain http(s) addresses under note paths, nothing else survives. */
export function cleanCoverUrls(x: unknown): Record<string, string> {
  if (!isObject(x)) return {};
  return Object.fromEntries(
    Object.entries(x).filter(([path, url]) => isSafeKey(path) && typeof url === "string" && /^https?:\/\//i.test(url)),
  ) as Record<string, string>;
}

/** Remembered adds of recipes to lists: only well-formed records survive. */
export function cleanListRecipes(x: unknown): ListRecipes {
  if (!isObject(x)) return {};
  const lists = Object.entries(x).flatMap(([list, records]) => {
    if (!isSafeKey(list) || !isObject(records)) return [];
    const kept = Object.entries(records).flatMap(([path, rec]): [string, RecipeRecord][] => {
      if (!isSafeKey(path) || !isObject(rec) || !Array.isArray(rec.parts) || typeof rec.title !== "string") return [];
      const parts = rec.parts.filter(isObject).flatMap((p) =>
        typeof p.factor === "number" && p.factor > 0 && Array.isArray(p.skipped) && typeof p.sig === "string"
          ? [
              {
                factor: p.factor,
                skipped: p.skipped.filter((k): k is string => typeof k === "string"),
                sig: p.sig,
                ...(typeof p.count === "number" && p.count >= 1 ? { count: Math.floor(p.count) } : {}),
              },
            ]
          : [],
      );
      const at = typeof rec.at === "number" ? rec.at : 0;
      return parts.length
        ? [[path, { parts, title: rec.title, at, ...(rec.unsure === true ? { unsure: true } : {}) }]]
        : [];
    });
    return kept.length ? [[list, Object.fromEntries(kept)] as const] : [];
  });
  return Object.fromEntries(lists);
}

/** The hidden costs of earlier versions: 2 EUR per extra store, 0.30 EUR per km (they were the defaults; ADR 0016 set both to 0, the amendment of 14.12.2026 set the km default back to 0.30). */
const OLD_COSTS = { shopStoreCost: 2, shopKmCost: 0.3 } as const;

/**
 * Once per vault (the values and the flag are in the synced settings): a saved cost that equals the old default exactly was never chosen by the user, so it becomes 0. Any other
 * saved value stays and counts. The flag `shopCostsReset` is set at the same time, so a value the user types later (also 2) stays.
 */
function resetOldCosts(s: Record<string, unknown>): Record<string, unknown> {
  if (s.shopCostsReset === true) return s;
  const out: Record<string, unknown> = { ...s, shopCostsReset: true };
  for (const [key, old] of Object.entries(OLD_COSTS)) if (out[key] === old) out[key] = 0;
  return out;
}

/**
 * Once per vault (ADR 0016, amendment of 14.12.2026): a saved cost per km of exactly 0 came from the reset above, not from the user, so it becomes the default 0.30 again. Any other saved value stays.
 * Runs after `resetOldCosts`, so an old saved 0.3 ends at 0.30 either way; a 0 counts only if the reset gave it (see `fromReset`). The flag `shopKmCostBack` keeps a 0 the user sets later.
 */
function restoreKmCost(s: Record<string, unknown>, before: Record<string, unknown>): Record<string, unknown> {
  if (s.shopKmCostBack === true) return s;
  const out: Record<string, unknown> = { ...s, shopKmCostBack: true };
  // Only when the reset provably gave the 0: it was done before (flag), or it just turned 0.3 into 0. A 0 without the flag was chosen while 0.30 was the default.
  const fromReset = before.shopCostsReset === true || before.shopKmCost === OLD_COSTS.shopKmCost;
  if (out.shopKmCost === 0 && fromReset) out.shopKmCost = DEFAULT_SHOP_SETTINGS.perKm;
  return out;
}

/**
 * A data.json read while the plugin runs (another device wrote it). When this device has done the cost migrations, the file counts as migrated too: a 0 that a device without the marker saved
 * is that user's choice, and must not be turned into 0.30 again.
 */
export function migrateExternal(raw: unknown, localDone: boolean): Partial<Settings> {
  return migrateSettings(localDone && isObject(raw) ? { ...raw, shopCostsReset: true, shopKmCostBack: true } : raw);
}

/** A saved data.json that lacks the marker of the km migration: the plugin writes the migrated settings once at load, so the marker is in the file and another device's later 0 is not turned back. */
export function needsMigrationWrite(raw: unknown): boolean {
  return isObject(raw) && raw.shopKmCostBack !== true;
}

/** The flat AI keys as saved, each one only if it has the right type (the defaults otherwise). */
function flatAiOf(s: Record<string, unknown>): FlatAi {
  const out: Record<string, unknown> = { ...NO_FLAT_AI };
  for (const [k, v] of Object.entries(NO_FLAT_AI)) if (typeof s[k] === typeof v) out[k] = s[k];
  if (s.aiProvider !== "anthropic" && s.aiProvider !== "openai") out.aiProvider = NO_FLAT_AI.aiProvider;
  return out as unknown as FlatAi;
}

/**
 * Several own AIs (ADR 0022): a saved list is checked (untrusted file); without the key `aiProfiles` (a data.json from
 * before 1.4) the AI of the flat keys becomes the profile `main`, if something of it was set up. `[]` stays `[]`, so a
 * removed AI does not come back from the flat keys. A bad `aiDefault` becomes the first profile.
 */
function aiProfilesOf(s: Record<string, unknown>) {
  if (s.aiProfiles !== undefined) s.aiProfiles = cleanAiProfiles(s.aiProfiles);
  else {
    const flat = flatAiOf(s);
    const main = flatSetUp(flat) ? cleanAiProfiles([profileFromFlat(flat)]) : [];
    if (main.length) [s.aiProfiles, s.aiDefault] = [main, MAIN_ID];
  }
  const profiles = (s.aiProfiles ?? []) as { id: string }[];
  if (!profiles.some((p) => p.id === s.aiDefault)) {
    if (profiles.length) s.aiDefault = profiles[0].id;
    else delete s.aiDefault;
  }
}

/** Saved settings in any version to the current shape (renamed keys, defaults for older installations). */
export function migrateSettings(raw: unknown): Partial<Settings> {
  if (!isObject(raw)) return {};
  const s = renameKeys(raw, SETTINGS_KEYS);
  if (Array.isArray(s.jobs))
    s.jobs = s.jobs
      .filter(isObject)
      .map((j) => cleanNote(cleanLocal(cleanRetryOf(legacyError(renameKeys(j, JOB_KEYS))))));
  if ("coverUrls" in s) s.coverUrls = cleanCoverUrls(s.coverUrls);
  if ("listRecipes" in s) s.listRecipes = cleanListRecipes(s.listRecipes);
  // A data.json from before the layout (ADR 0015) has an explicit recipe folder, "" (top level) included: nothing is reinterpreted.
  if (typeof s.folderAuto !== "boolean") s.folderAuto = false;
  if (typeof s.moveUnfinished !== "string") delete s.moveUnfinished;
  // Installations from before the note format setting keep writing German notes (issue #1).
  if (!("noteFormat" in s)) s.noteFormat = "de";
  // Stored values stay (de, en); a value that is not a choice falls back to the default ("like the interface").
  if (!NOTE_LANG_SETTINGS.includes(s.noteFormat as NoteLangSetting)) delete s.noteFormat;
  // The chosen AI preset is only a name; anything else is dropped and the preset is recognised again (#197).
  if (typeof s.aiPreset !== "string") delete s.aiPreset;
  if (!AI_PICTURES.includes(s.aiPictures as AiPictures)) delete s.aiPictures;
  if (typeof s.aiPicturesFor !== "string") delete s.aiPicturesFor;
  if (!LANGUAGE_SETTINGS.includes(s.language as LanguageSetting)) delete s.language;
  aiProfilesOf(s);
  return restoreKmCost(resetOldCosts(s), s);
}
