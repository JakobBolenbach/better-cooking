// Preview of the page "Settings" (#250): ?einstellungen=1 opens it, ?einstellungen=ai|recipes|shopping|plan|cook|look|advanced a
// category. A store in memory with the defaults of the plugin (no Obsidian, nothing is written); the secrets only remember
// that one was typed. &bestehend=1 pretends Claude is set up, so the rows that depend on it show.
import { makeNoteFormat } from "../src/noteFormat";
import { DEFAULTS, type Settings } from "../src/settings";
import { CATEGORIES, type SettingsStart } from "../src/settingsCategories";
import type { SettingsStore } from "../src/settingsStore";
import type { TimerVolume } from "../src/timerSound";
import { toast } from "./previewToast";

/** ?einstellungen=<category> or ?einstellungen=video (the explanation "How video reading works"). */
export const previewCategory = (param: string | null): SettingsStart | undefined =>
  param === "video" ? "video" : CATEGORIES.find((c) => c.id === param)?.id;

export function previewSettings(o: {
  existing: boolean;
  render: () => void;
  patch?: Partial<Settings>;
}): SettingsStore {
  let settings: Settings = { ...DEFAULTS, folder: "Recipes", processor: o.existing ? "claude" : "auto", ...o.patch };
  let volume: TimerVolume = "normal";
  let fetchAuto = true;
  const secrets = new Set<string>(o.existing ? ["rezepte-claude-token"] : []);
  return {
    settings: () => settings,
    save: (patch) => {
      settings = { ...settings, ...patch };
      o.render();
      return Promise.resolve();
    },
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
