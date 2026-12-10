// Several own AIs (ADR 0022): the profiles in data.json (`aiProfiles`, `aiDefault`), their names in the secret storage and
// the local storage, the check of an untrusted data.json, the migration of the one AI of earlier versions into the profile
// `main`, and the mirror of `main` in the old flat keys for older versions on other devices. Pure, tested in
// tests/aiProfiles.test.ts.
import { AI_KEY_ID, endpointValid, type AiProvider, type AiSettings } from "./ai";
import { AI_PICTURES, type AiPictures } from "./aiImage";
import { AI_KEY_HOST_STORAGE } from "./aiKeyBinding";
import { OTHER_PRESET, currentPreset, presetById } from "./aiPresets";

/** One AI the user set up. Capabilities are not stored; they are derived from the fields (ADR 0022 decision 4). */
export interface AiProfile {
  /** Stable, never shown: 8 characters of `a-z0-9`, or `main` for the AI of earlier versions. */
  id: string;
  /** Shown to the user; plain text, at most `NAME_MAX` characters. */
  name: string;
  /** Which preset of src/aiPresets.ts was chosen; "": none chosen (recognised from provider and address). */
  preset: string;
  provider: AiProvider;
  endpoint: string;
  model: string;
  /** The picture settings of ADR 0013, per profile: the consent, the image model, the origin they were given for. */
  pictures: AiPictures;
  imageModel: string;
  picturesFor: string;
}

/** The fixed id of the AI that earlier versions knew; it keeps the old secret and binding names. */
export const MAIN_ID = "main";
/** At most this many profiles can be added (ADR 0022 decision 3); a merge may leave more for a while. */
export const MAX_PROFILES = 5;
export const NAME_MAX = 40;
const TEXT_MAX = 500;

const ID = /^([a-z0-9]{8}|main)$/;
export const profileIdValid = (id: unknown): id is string => typeof id === "string" && ID.test(id);

/** A new id, unlike the given ones. `random` is passed in so tests control it. */
export function newProfileId(taken: readonly string[], random: () => number = Math.random): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  for (;;) {
    const id = Array.from({ length: 8 }, () => chars[Math.floor(random() * chars.length) % chars.length]).join("");
    if (!taken.includes(id)) return id;
  }
}

/** The secret storage id of a profile's key; `main` keeps the id of earlier versions, so its saved key is not touched. */
export const secretIdOf = (id: string): string => (id === MAIN_ID ? AI_KEY_ID : `${AI_KEY_ID}-${id}`);

/** The local storage key of the origin a profile's key is bound to (src/aiKeyBinding.ts); `main` keeps the old key. */
export const bindingKeyOf = (id: string): string =>
  id === MAIN_ID ? AI_KEY_HOST_STORAGE : `${AI_KEY_HOST_STORAGE}-${id}`;

/** Provider, address and model of a profile, as the request functions take them. */
export const aiOf = (p: Pick<AiProfile, "provider" | "endpoint" | "model">): AiSettings => ({
  provider: p.provider,
  endpoint: p.endpoint,
  model: p.model,
});

const text = (v: unknown, max = TEXT_MAX): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** One profile from an untrusted value, or null. */
function cleanProfile(x: unknown): AiProfile | null {
  if (!isObject(x) || !profileIdValid(x.id)) return null;
  if (x.provider !== "anthropic" && x.provider !== "openai") return null;
  const endpoint = text(x.endpoint, 2000);
  if (!endpointValid(endpoint)) return null;
  return {
    id: x.id,
    name: text(x.name, NAME_MAX),
    preset: typeof x.preset === "string" && presetById(x.preset) ? x.preset : "",
    provider: x.provider,
    endpoint,
    model: text(x.model),
    pictures: AI_PICTURES.includes(x.pictures as AiPictures) ? (x.pictures as AiPictures) : "ask",
    imageModel: text(x.imageModel),
    picturesFor: text(x.picturesFor),
  };
}

/** The profiles of data.json (edited by hand and synced, so untrusted): well-formed ones, no duplicate ids, at most `MAX_PROFILES`. */
export function cleanAiProfiles(x: unknown): AiProfile[] {
  if (!Array.isArray(x)) return [];
  const out: AiProfile[] = [];
  for (const item of x) {
    const p = cleanProfile(item);
    if (p && !out.some((o) => o.id === p.id)) out.push(p);
    if (out.length >= MAX_PROFILES) break;
  }
  return out;
}

/** The default profile: the one `aiDefault` names, else the first; undefined without profiles. */
export function defaultProfile(profiles: readonly AiProfile[], def: string): AiProfile | undefined {
  return profiles.find((p) => p.id === def) ?? profiles[0];
}

/** The flat AI keys of earlier versions (src/settings.ts). */
export interface FlatAi {
  aiProvider: AiProvider;
  aiEndpoint: string;
  aiModel: string;
  aiPreset: string;
  aiPictures: AiPictures;
  aiImageModel: string;
  aiPicturesFor: string;
}

/** The suggested name of a profile: the product name of its preset, else the host of its address, else "My AI". */
export function suggestedName(f: Pick<FlatAi, "aiPreset" | "aiProvider" | "aiEndpoint">): string {
  const preset = currentPreset(f);
  if (preset.id !== OTHER_PRESET) return preset.name;
  try {
    return new URL(f.aiEndpoint.trim()).host || "My AI";
  } catch {
    return "My AI";
  }
}

/** A profile from the flat keys, with the given id (the migration makes `main`). */
export function profileFromFlat(f: FlatAi, id: string = MAIN_ID): AiProfile {
  return {
    id,
    name: suggestedName(f).slice(0, NAME_MAX),
    preset: f.aiPreset,
    provider: f.aiProvider,
    endpoint: f.aiEndpoint,
    model: f.aiModel,
    pictures: f.aiPictures,
    imageModel: f.aiImageModel,
    picturesFor: f.aiPicturesFor,
  };
}

/** The flat keys that describe a profile. */
export function flatOf(p: AiProfile): FlatAi {
  return {
    aiProvider: p.provider,
    aiEndpoint: p.endpoint,
    aiModel: p.model,
    aiPreset: p.preset,
    aiPictures: p.pictures,
    aiImageModel: p.imageModel,
    aiPicturesFor: p.picturesFor,
  };
}

/** The flat keys of an AI that is not set up (the defaults of src/settings.ts). */
export const NO_FLAT_AI: FlatAi = {
  aiProvider: "anthropic",
  aiEndpoint: "",
  aiModel: "",
  aiPreset: "",
  aiPictures: "ask",
  aiImageModel: "",
  aiPicturesFor: "",
};

/** Something of an AI was set up in the flat keys (the migration makes the profile `main` only then). */
export const flatSetUp = (f: Pick<FlatAi, "aiPreset" | "aiEndpoint" | "aiModel">): boolean =>
  !!(f.aiPreset.trim() || f.aiEndpoint.trim() || f.aiModel.trim());

/**
 * The mirror for older versions on other devices (ADR 0022 decision 1): the flat keys show `main` while it exists, and
 * nothing when it is gone. Never read by this version once `aiProfiles` exists.
 */
export function mirrorOf(profiles: readonly AiProfile[]): FlatAi {
  const main = profiles.find((p) => p.id === MAIN_ID);
  return main ? flatOf(main) : NO_FLAT_AI;
}

/**
 * A key saved by an earlier version with no AI in the settings (ADR 0022 decision 1): the profile `main` keeps it. Only while
 * `aiProfiles` is absent (the pure migration cannot see the secret storage, so the plugin start asks this).
 */
export function keptKeyProfile<S extends FlatAi & { aiProfiles?: AiProfile[]; aiDefault: string }>(
  s: S,
  hasKey: boolean,
): S {
  if (s.aiProfiles || !hasKey) return s;
  // Checked like a list from the file: a flat address that is not valid makes no profile (it would be dropped on reading).
  const main = cleanAiProfiles([profileFromFlat(s)]);
  return main.length ? { ...s, aiProfiles: main, aiDefault: MAIN_ID } : s;
}

const FLAT_KEYS = Object.keys(NO_FLAT_AI) as (keyof FlatAi)[];

/**
 * A change of the flat AI keys (the settings tab, the first-start guide and the picture question write them, until they
 * edit profiles themselves) applied to the profile `main`, whose mirror the flat keys are, so the profiles stay the truth:
 * `main` is changed, made when there is none and the change sets something up, or removed when the change leaves nothing
 * of it set up. The result carries the profiles, the default and the mirror. A change without a flat AI key is returned
 * as it is. The flat keys of the settings are not read here: once the list exists an edit of them on an older version is
 * not taken over (ADR 0022 decision 1).
 */
export function flatEdit<S extends FlatAi & { aiProfiles?: AiProfile[]; aiDefault: string }>(
  settings: S,
  change: Partial<S>,
): Partial<S> {
  if (!FLAT_KEYS.some((k) => k in change) || "aiProfiles" in change) return change;
  const profiles = settings.aiProfiles ?? [];
  const main = profiles.find((p) => p.id === MAIN_ID);
  const flat = { ...(main ? flatOf(main) : settings.aiProfiles ? NO_FLAT_AI : settings), ...pickFlat(change) };
  let next: AiProfile[];
  if (!flatSetUp(flat)) {
    if (!main) return change;
    next = profiles.filter((p) => p.id !== MAIN_ID);
  } else if (main) next = profiles.map((p) => (p.id === MAIN_ID ? edited(p, flat) : p));
  else next = [...profiles, profileFromFlat(flat)];
  const aiDefault = next.some((p) => p.id === settings.aiDefault) ? settings.aiDefault : (next[0]?.id ?? "");
  return { ...change, aiProfiles: next, aiDefault, ...mirrorOf(next) };
}

function pickFlat(change: Partial<FlatAi>): Partial<FlatAi> {
  return Object.fromEntries(FLAT_KEYS.filter((k) => k in change).map((k) => [k, change[k]]));
}

/** A profile with the fields of the flat keys; a name that was the suggestion follows the new suggestion. */
function edited(p: AiProfile, f: FlatAi): AiProfile {
  const fresh = profileFromFlat(f, p.id);
  return { ...fresh, name: p.name === suggestedName(flatOf(p)).slice(0, NAME_MAX) ? fresh.name : p.name };
}
