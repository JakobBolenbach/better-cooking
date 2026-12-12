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

export const FLAT_KEYS = Object.keys(NO_FLAT_AI) as (keyof FlatAi)[];

/** A settings patch split into the flat AI keys (which belong to a profile) and the rest. */
export function splitFlat<S extends Partial<FlatAi>>(patch: S): { flat: Partial<FlatAi>; rest: Omit<S, keyof FlatAi> } {
  const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => !(FLAT_KEYS as string[]).includes(k)));
  return { flat: pickFlat(patch), rest: rest as Omit<S, keyof FlatAi> };
}

/** The list, a default that is in it (else the first) and the mirror of `main`: what a change of the profiles writes. */
export function listPatch(next: AiProfile[], def: string): { aiProfiles: AiProfile[]; aiDefault: string } & FlatAi {
  const aiDefault = next.some((p) => p.id === def) ? def : (next[0]?.id ?? "");
  return { aiProfiles: next, aiDefault, ...mirrorOf(next) };
}

/**
 * A change of the settings of one profile in the shape of the flat keys (the settings rows and the first-start guide edit
 * the profile chosen for editing this way): the profile is changed, or made with this id when it is not there and the
 * change sets something up. Returns the patch for the settings; empty when nothing changes.
 */
export function profileEdit(
  settings: { aiProfiles?: AiProfile[]; aiDefault: string } & FlatAi,
  id: string,
  change: Partial<FlatAi>,
): Partial<{ aiProfiles: AiProfile[]; aiDefault: string } & FlatAi> {
  const profiles = settings.aiProfiles ?? [];
  const old = profiles.find((p) => p.id === id);
  const flat = { ...(old ? flatOf(old) : settings.aiProfiles ? NO_FLAT_AI : settings), ...pickFlat(change) };
  if (old)
    return listPatch(
      profiles.map((p) => (p.id === id ? edited(p, flat) : p)),
      settings.aiDefault,
    );
  if (!flatSetUp(flat)) return {};
  return listPatch([...profiles, profileFromFlat(flat, id)], profiles.length ? settings.aiDefault : id);
}

/**
 * A new profile with nothing set up yet; its name is empty, so it shows the suggestion of the preset chosen later. It is
 * `main` while no profile has that id (only `main` is mirrored for older versions, and the fields and the guide make `main`
 * on an empty list too), else it has a random id.
 */
export function newProfile(profiles: readonly AiProfile[], random: () => number = Math.random): AiProfile {
  const taken = profiles.map((p) => p.id);
  const id = taken.includes(MAIN_ID) ? newProfileId(taken, random) : MAIN_ID;
  return { ...profileFromFlat(NO_FLAT_AI, id), name: "" };
}

/** The name a profile shows when it has none of its own: the suggestion of its preset, or "" while nothing is set up. */
const shownName = (p: AiProfile): string => p.name || (flatSetUp(flatOf(p)) ? suggestedName(flatOf(p)) : "");

/**
 * A copy of a profile for "Duplicate": the same provider, address, model and picture settings under a new id (never `main`,
 * that id belongs to the first AI) and a name that is free: the source's name with the next free number ("Google Gemini 2").
 * The source keeps its name (ADR 0022: names are told apart). Undefined for an id that is not in the list.
 */
export function duplicateProfile(
  profiles: readonly AiProfile[],
  id: string,
  random: () => number = Math.random,
): AiProfile | undefined {
  const from = profiles.find((p) => p.id === id);
  if (!from) return undefined;
  const base = shownName(from).replace(/ \d+$/, "");
  const taken = new Set(profiles.map(shownName));
  let name = "";
  if (base)
    for (let n = 2; !name || taken.has(name); n++) name = `${base.slice(0, NAME_MAX - String(n).length - 1)} ${n}`;
  return { ...from, id: newProfileId(profiles.map((p) => p.id).concat(MAIN_ID), random), name };
}

/** The list without a profile, as a patch (the default moves to the first remaining one). */
export const removedPatch = (s: { aiProfiles?: AiProfile[]; aiDefault: string }, id: string) =>
  listPatch(
    (s.aiProfiles ?? []).filter((p) => p.id !== id),
    s.aiDefault,
  );

/**
 * The names shown in the list and the picker: the profile's name, or the suggestion of its preset when it has none (`unset` while nothing is set up); equal
 * names (after a merge, or two profiles of one provider) are told apart by the model, else by a number (ADR 0022 decision 1).
 */
export function profileLabels(profiles: readonly AiProfile[], unset = "New AI"): Map<string, string> {
  const base = profiles.map((p) => p.name || (flatSetUp(flatOf(p)) ? suggestedName(flatOf(p)) : unset));
  return new Map(
    profiles.map((p, i) => {
      const same = profiles.filter((_, j) => base[j] === base[i]);
      if (same.length === 1) return [p.id, base[i]];
      const byModel = same.filter((q) => q.model === p.model).length === 1 && p.model;
      return [p.id, byModel ? `${base[i]} (${p.model})` : `${base[i]} ${same.indexOf(p) + 1}`];
    }),
  );
}

/** The profile id a secret storage id belongs to (`better-cooking-ai-key` is `main`); undefined for any other secret. */
export function profileOfSecret(secretId: string): string | undefined {
  if (secretId === AI_KEY_ID) return MAIN_ID;
  const id = secretId.startsWith(`${AI_KEY_ID}-`) ? secretId.slice(AI_KEY_ID.length + 1) : "";
  return profileIdValid(id) && id !== MAIN_ID ? id : undefined;
}

function pickFlat(change: Partial<FlatAi>): Partial<FlatAi> {
  return Object.fromEntries(FLAT_KEYS.filter((k) => k in change).map((k) => [k, change[k]]));
}

/** A profile with the fields of the flat keys; a name that was the suggestion follows the new suggestion. */
function edited(p: AiProfile, f: FlatAi): AiProfile {
  const fresh = profileFromFlat(f, p.id);
  return { ...fresh, name: p.name === suggestedName(flatOf(p)).slice(0, NAME_MAX) ? fresh.name : p.name };
}
