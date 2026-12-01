// The settings that are not about importing (#250): look, recipe notes, lists, cooking mode and the rest. Part of the one
// definition (src/settingsSpec.ts); the imports and the AI are in src/settingsSpecsImport.ts.
import { tr, type Key, type LanguageSetting, type NoteLangSetting } from "./i18n";
import { readExtraProperties } from "./extraProperties";
import { FIELD_IDS, makeNoteFormat, ownFieldNames } from "./noteFormat";
import type { Settings } from "./settings";
import type { SettingSpec } from "./settingsSpec";
import { TIMER_VOLUMES, type TimerVolume } from "./timerSound";
import type { ColorMode, Palette } from "./types";

type Bool = { [K in keyof Settings]-?: Settings[K] extends boolean ? K : never }[keyof Settings];

/** A switch for a setting that is on or off. */
export function toggle(
  id: Bool,
  category: SettingSpec["category"],
  name: Key,
  desc?: Key,
  more: Partial<SettingSpec> = {},
): SettingSpec {
  return {
    id,
    category,
    name,
    desc: desc && (() => tr(desc)),
    keys: [id],
    type: "toggle",
    get: (s) => s[id],
    set: (v) => ({ [id]: v }),
    ...more,
  } as SettingSpec;
}

const VOLUME_LABEL: Record<TimerVolume, Key> = {
  off: "timerVolumeOff",
  low: "timerVolumeLow",
  normal: "timerVolumeNormal",
  loud: "timerVolumeLoud",
};

/** Path of a list note: what the user chose (empty: automatic) and, below, the file in use (#76). */
function listNote(kind: "shoppingList" | "mealPlan", category: "shopping" | "plan", name: Key, desc: Key): SettingSpec {
  return {
    id: kind,
    category,
    name,
    keys: [kind],
    desc: (st) => `${tr(desc)} ${tr("listInUse", { file: st.listPath(kind) })}`,
    type: "text",
    placeholder: () => tr("listAutomatic"),
    get: (s) => s[kind],
    parse: (v) => ({ ok: true, patch: { [kind]: v.trim() } }),
  };
}

export const APP_SPECS: SettingSpec[] = [
  {
    id: "language",
    category: "look",
    name: "setLanguage",
    desc: () => tr("setLanguageDesc"),
    aliases: ["Sprache", "Language"],
    keys: ["language"],
    redraw: true,
    type: "select",
    options: () => [
      ["auto", tr("languageAuto")],
      ["de", "Deutsch"],
      ["en", "English"],
    ],
    get: (st) => st.settings().language,
    set: (st, v) => st.save({ language: v as LanguageSetting }),
  },
  {
    id: "mode",
    category: "look",
    name: "appearance",
    desc: () => tr("setAppearanceDesc"),
    keys: ["mode"],
    type: "select",
    options: () => [
      ["system", tr("modeAuto")],
      ["hell", tr("modeLight")],
      ["dunkel", tr("modeDark")],
    ],
    get: (st) => st.settings().mode,
    set: (st, v) => st.save({ mode: v as ColorMode }),
  },
  {
    id: "palette",
    category: "look",
    name: "setColors",
    desc: () => tr("setColorsDesc"),
    aliases: ["Style Settings", "Theme"],
    keys: ["palette"],
    type: "select",
    options: () => [
      ["kitchen", tr("colorsKitchen")],
      ["calm", tr("colorsCalm")],
      ["obsidian", tr("colorsObsidian")],
    ],
    get: (st) => st.settings().palette,
    set: (st, v) => st.save({ palette: v as Palette }),
  },
  {
    id: "folder",
    category: "recipes",
    name: "setFolder",
    desc: () => tr("setFolderDesc"),
    keys: ["folder"],
    viewStep: "recipes",
    type: "custom",
  },
  {
    id: "noteFormat",
    category: "recipes",
    name: "setNoteFormat",
    desc: () => tr("setNoteFormatDesc"),
    keys: ["noteFormat"],
    type: "select",
    options: () => [
      ["ui", tr("setNoteFormatUi")],
      ["de", tr("setNoteFormatDe")],
      ["en", tr("setNoteFormatEn")],
    ],
    get: (st) => st.settings().noteFormat,
    set: (st, v) => st.save({ noteFormat: v as NoteLangSetting }),
  },
  {
    id: "fieldNames",
    category: "recipes",
    name: "setFieldNames",
    desc: () => tr("setFieldNamesDesc", { ids: FIELD_IDS.join(", ") }),
    keys: ["fieldNames"],
    type: "lines",
    placeholder: () => "category: tags",
    get: (s) => s.fieldNames,
    set: (v) => ({ fieldNames: v }),
    hints: (st, text) => makeNoteFormat(st.noteLang(), text).hints,
  },
  {
    id: "extraProperties",
    category: "recipes",
    name: "setExtra",
    desc: () => tr("setExtraDesc"),
    keys: ["extraProperties"],
    type: "lines",
    placeholder: () => tr("setExtraPlaceholder"),
    get: (s) => s.extraProperties,
    set: (v) => ({ extraProperties: v }),
    hints: (st, text) => readExtraProperties(text, ownFieldNames(st.noteFormat())).hints,
  },
  listNote("shoppingList", "shopping", "setShoppingList", "setShoppingListDesc"),
  {
    id: "stores",
    category: "shopping",
    name: "setStores",
    desc: () => tr("setStoresDesc"),
    keys: ["stores"],
    type: "lines",
    placeholder: () => "Rewe: Mehl, Milch\ndm: Backpapier",
    get: (s) => s.stores,
    set: (v) => ({ stores: v }),
    hints: () => [],
  },
  listNote("mealPlan", "plan", "setMealPlan", "setMealPlanDesc"),
  {
    id: "timerVolume",
    category: "cook",
    name: "setTimerVolume",
    desc: () => `${tr("setTimerVolumeDesc")} ${tr("timerPhoneHint")}`,
    aliases: ["Timer", "Gong", "Alarm", "Sound"],
    keys: [],
    type: "select",
    options: () => TIMER_VOLUMES.map((v) => [v, tr(VOLUME_LABEL[v])]),
    get: (st) => st.volume(),
    set: (st, v) => st.setVolume(v as TimerVolume),
    extra: { label: "setTimerTest", run: (st) => st.testSound() },
  },
  toggle("openOnStartup", "advanced", "setOpenOnStartup", "setOpenOnStartupDesc"),
  toggle("showWhatsNew", "advanced", "setWhatsNew", "setWhatsNewDesc"),
  {
    id: "setup",
    category: "advanced",
    name: "setupSettingsName",
    desc: () => tr("setupSettingsDesc"),
    aliases: ["Onboarding", "Setup", "Einrichtung", "Guide"],
    keys: [],
    type: "button",
    label: "setupSettingsButton",
    ui: "setup",
  },
];
