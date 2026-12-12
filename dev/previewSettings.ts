// Preview of the page "Settings" (#250): ?einstellungen=1 opens it, ?einstellungen=ai|recipes|shopping|plan|cook|look|advanced a
// category. A store in memory with the defaults of the plugin (no Obsidian, nothing is written); the secrets only remember
// that one was typed. &bestehend=1 pretends Claude is set up, so the rows that depend on it show.
import { makeNoteFormat } from "../src/noteFormat";
import { DEFAULTS, type Settings } from "../src/settings";
import { CATEGORIES, type SettingsStart } from "../src/settingsCategories";
import type { SettingsStore } from "../src/settingsStore";
import type { TimerVolume } from "../src/timerSound";
import { toast } from "./previewToast";
import { tr } from "../src/i18n";
import { keyOrigin } from "../src/aiKeyBinding";
import {
  MAIN_ID,
  MAX_PROFILES,
  aiOf,
  NO_FLAT_AI,
  defaultProfile,
  flatOf,
  listPatch,
  newProfile,
  duplicateProfile,
  profileEdit,
  profileFromFlat,
  profileLabels,
  removedPatch,
  secretIdOf,
} from "../src/aiProfiles";
import { aiListApi, editedAiSettings } from "../src/settingsAiList";

/** ?einstellungen=<category> or ?einstellungen=video (the explanation "How video reading works"). */
export const previewCategory = (param: string | null): SettingsStart | undefined =>
  param === "video" ? "video" : CATEGORIES.find((c) => c.id === param)?.id;

export function previewSettings(o: {
  existing: boolean;
  render: () => void;
  patch?: Partial<Settings>;
  /** Two or three AIs in the list "My AIs" (`&kis=2`, `&kis=3`). */
  ais?: number;
}): SettingsStore {
  let settings: Settings = { ...DEFAULTS, folder: "Recipes", processor: o.existing ? "claude" : "auto", ...o.patch };
  let volume: TimerVolume = "normal";
  let fetchAuto = true;
  const secrets = new Set<string>(o.existing ? ["rezepte-claude-token"] : []);
  // &kis=2 shows the list "My AIs" with two AIs (ADR 0022): Gemini as the default with a key, and Anthropic without one.
  // &kis=3 adds a second Gemini model without a key, so that "Use the key of Google Gemini" shows.
  const gemini = {
    ...NO_FLAT_AI,
    aiPreset: "gemini",
    aiProvider: "openai" as const,
    aiEndpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    aiModel: "gemini-flash",
  };
  if (o.ais)
    settings = {
      ...settings,
      aiProfiles: [
        profileFromFlat(gemini),
        profileFromFlat({ ...NO_FLAT_AI, aiPreset: "anthropic", aiModel: "claude-haiku" }, "ab12cd34"),
        ...(o.ais > 2 ? [profileFromFlat({ ...gemini, aiModel: "gemini-pro" }, "cd34ef56")] : []),
      ],
      aiDefault: "main",
    };
  if (o.ais) secrets.add("better-cooking-ai-key");
  const write = (patch: Partial<Settings>) => {
    settings = { ...settings, ...patch };
    o.render();
    return Promise.resolve();
  };
  // The list's service in memory, from the same pure rules as the plugin's (src/aiProfiles.ts); the key binding is not imitated.
  // The real service (src/aiService.ts) cannot be bundled here: it imports the requests of the AI, and these import Obsidian.
  let editing = "";
  const profiles = () => settings.aiProfiles ?? [];
  const def = () => defaultProfile(profiles(), settings.aiDefault)?.id ?? MAIN_ID;
  const ai = {
    profiles,
    defaultId: def,
    editingId: () => (profiles().some((x) => x.id === editing) ? editing : def()),
    labels: () => profileLabels(profiles(), tr("aiListNewAi")),
    flat: (id: string) => {
      const x = profiles().find((y) => y.id === id);
      return x ? flatOf(x) : NO_FLAT_AI;
    },
    keyState: (id: string) => (secrets.has(secretIdOf(id)) ? ("ok" as const) : ("none" as const)),
    hasKey: (id: string) => secrets.has(secretIdOf(id)),
    // As in the plugin: another AI of the same address origin that has a key.
    keySources: (id: string) => {
      const origin = keyOrigin(aiOf(profileFromFlat(ai.flat(id))));
      return profiles()
        .filter((x) => x.id !== id && !!origin && keyOrigin(aiOf(x)) === origin && secrets.has(secretIdOf(x.id)))
        .map((x) => x.id);
    },
    canAdd: () => profiles().length < MAX_PROFILES,
    add: async () => {
      const fresh = newProfile(profiles());
      await write(listPatch([...profiles(), fresh], settings.aiDefault || fresh.id));
      editing = fresh.id;
      return fresh.id;
    },
    duplicate: async (id: string) => {
      const copy = ai.canAdd() ? duplicateProfile(profiles(), id) : undefined;
      if (!copy) return { keyCopied: false, keyRefused: false };
      await write(listPatch([...profiles(), copy], settings.aiDefault || copy.id));
      editing = copy.id;
      return { id: copy.id, keyCopied: ai.copyKey(id, copy.id), keyRefused: false };
    },
    edit: (id: string) => {
      editing = id;
      o.render();
    },
    setDefault: (id: string) => write({ aiDefault: id }),
    remove: async (id: string) => {
      secrets.delete(secretIdOf(id));
      await write(removedPatch(settings, id));
      return true;
    },
    copyKey: (from: string, to: string) => {
      if (!ai.keySources(to).includes(from)) return false;
      secrets.add(secretIdOf(to));
      o.render();
      return true;
    },
    stopEditing: () => {
      editing = "";
    },
    saveFlat: async (id: string, change: Partial<Settings>) => {
      const patch = profileEdit(settings, id, change);
      if (Object.keys(patch).length) await write(patch);
    },
  };
  return {
    ...editedAiSettings(() => settings, write, ai),
    aiList: () => aiListApi(ai),
    secretSaved: (id) => secrets.has(id),
    setSecret: (id, name, value) => {
      if (value) secrets.add(id);
      else secrets.delete(id);
      toast(value ? `${name}: saved` : `${name}: removed`);
      o.render();
      return true;
    },
    volume: () => volume,
    setVolume: (v) => {
      volume = v;
    },
    fetchAuto: () => fetchAuto,
    setFetchAuto: (on) => {
      fetchAuto = on;
    },
    testSound: () => toast("gong"),
    ready: () => ({ claude: o.existing, github: false }),
    processorName: () => (o.existing ? "Claude" : null),
    listPath: (kind) =>
      ({
        mealPlan: "Wochenplan.md",
        storesNote: "Läden.md",
        cardsNote: "Kundenkarten.md",
        shoppingList: "Einkaufsliste.md",
      })[kind],
    aiKeyNotice: () => null,
    confirmAiKey: () => undefined,
    noteLang: () => "de",
    noteFormat: () => makeNoteFormat("de", settings.fieldNames).format,
  };
}
