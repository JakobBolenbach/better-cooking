// One definition of every option of the user (#250), read by the settings tab (src/settingsTabRows.ts) and by the page
// "Settings" of the view (src/ui/settingsFields.tsx). A definition says what the setting is called, explains, reads, checks
// and writes; both places show and save it through `commitSetting` and `settingValue` on one `SettingsStore`, so labels,
// descriptions, defaults and validation exist once. Pure, tests in tests/settingsSpec.test.ts.
import type { Key } from "./i18n";
import { tr } from "./i18n";
import type { Settings } from "./settings";
import type { Category } from "./settingsCategories";
import type { SettingsStore } from "./settingsStore";
import type { ChangeStep } from "./setupChange";

export type Patch = Partial<Settings>;

/** A text that was checked: what to write, or why not (`hint`: a text shown at the field, none: only not saved). */
export type Parsed = { ok: true; patch: Patch } | { ok: false; hint?: string };

interface Base {
  /** Stable id, also the name of the secret or the key. */
  id: string;
  category: Category;
  name: Key;
  /** The full explanation (the tab shows it under the name, the view behind "More"); can depend on other settings. */
  desc?: (st: SettingsStore) => string;
  /** One short sentence in plain words, which is all the view shows at first (about twenty words at most). */
  brief?: Key;
  /** Extra words for the search of Obsidian's settings. */
  aliases?: string[];
  /** Keys of `Settings` the definition writes (their category in `SETTING_CATEGORY` is this definition's). */
  keys: (keyof Settings)[];
  /** Hidden while false (a setting that makes sense only with another one). */
  visible?: (st: SettingsStore) => boolean;
  /** Rarely needed: the view draws it in a group "More" at the end of its category (the tab keeps its place). */
  more?: boolean;
  /** The view shows the warning about the saved AI key under this field, with Confirm (#197). */
  notice?: "aiKey";
  /** The tab draws all rows again after a change (names change, rows appear or go). */
  redraw?: boolean;
  /** The tab draws all rows again when this value changes (a row elsewhere appears or goes with it, like the picture rows with the address). */
  redrawWhen?: (s: Settings) => unknown;
  /**
   * The view does not draw this one as a field: the guided change of the first-start guide covers it (folder with
   * suggestions and creation, provider with key binding and connection test). The tab draws its own row.
   */
  viewStep?: ChangeStep;
}

export type SettingSpec = Base &
  (
    | { type: "toggle"; get: (s: Settings) => boolean; set: (v: boolean) => Patch }
    | {
        type: "select";
        options: () => [value: string, label: string][];
        get: (st: SettingsStore) => string;
        set: (st: SettingsStore, v: string) => Promise<void> | void;
        /** A button next to the list (the sound test). */
        extra?: { label: Key; run: (st: SettingsStore) => void };
      }
    | {
        type: "text";
        placeholder: () => string;
        get: (s: Settings) => string;
        parse: (input: string, s: Settings) => Parsed;
      }
    | {
        type: "lines";
        placeholder: () => string;
        get: (s: Settings) => string;
        set: (v: string) => Patch;
        /** Warnings for lines that are skipped. */
        hints: (st: SettingsStore, text: string) => string[];
      }
    | { type: "secret"; placeholder: string }
    | {
        type: "button";
        label: Key;
        run?: (st: SettingsStore) => Promise<void> | void;
        ui?: ButtonUi;
      }
    | { type: "custom" }
  );

/** What a button of the settings opens instead of running something: the first-start guide, the page Stores & prices, or What's new. */
export type ButtonUi = "setup" | "stores" | "news";

/** What a button does, as one value to `switch` over (so a new `ButtonUi` is a type error where it is not handled); "run" is `spec.run`. */
export const buttonKind = (spec: { ui?: ButtonUi }): ButtonUi | "run" => spec.ui ?? "run";

/** The end of a `switch` that must cover every case. */
export function assertNever(x: never): never {
  throw new Error(`unhandled case: ${String(x)}`);
}

export type SettingValue = string | boolean;

/** What the setting is now, as the field shows it (`custom` and `button` have no value). */
export function settingValue(spec: SettingSpec, st: SettingsStore): SettingValue {
  switch (spec.type) {
    case "toggle":
      return spec.get(st.settings());
    case "select":
      return spec.get(st);
    case "text":
    case "lines":
      return spec.get(st.settings());
    default:
      return "";
  }
}

/** The explanation under the name in Obsidian's settings tab: the long explanation, or the short sentence where there is none. */
export const settingDesc = (spec: SettingSpec, st: SettingsStore): string =>
  spec.desc ? spec.desc(st) : spec.brief ? tr(spec.brief) : "";

/** What "More" adds in the view, below the short sentence: the long explanation, never the short sentence again (a setting with nothing to add has none, #657). */
export const settingMore = (spec: SettingSpec, st: SettingsStore): string => (spec.desc ? spec.desc(st) : "");

export const settingVisible = (spec: SettingSpec, st: SettingsStore): boolean => !spec.visible || spec.visible(st);

/** Whether the settings page draws a field for this setting: not a guided one (`viewStep`), visible, and of a type with a field. */
export const drawnInView = (spec: SettingSpec, st: SettingsStore): boolean =>
  !spec.viewStep && settingVisible(spec, st) && spec.type !== "custom";

export interface Committed {
  /** The value was written. */
  saved: boolean;
  /** Text for the field (a value that is not valid). */
  hint?: string;
}

/**
 * The one way a changed value is written, from the tab and from the view: checks the input, writes through the store.
 * `input` is a boolean for a toggle and the text or the chosen value for the others.
 */
export async function commitSetting(spec: SettingSpec, st: SettingsStore, input: SettingValue): Promise<Committed> {
  if (spec.type === "toggle" && typeof input === "boolean") {
    await st.save(spec.set(input));
    return { saved: true };
  }
  if (typeof input !== "string") return { saved: false };
  if (spec.type === "select") {
    await spec.set(st, input);
    return { saved: true };
  }
  if (spec.type === "lines") {
    await st.save(spec.set(input));
    return { saved: true };
  }
  if (spec.type === "text") {
    const r = spec.parse(input, st.settings());
    if (!r.ok) return { saved: false, hint: r.hint };
    await st.save(r.patch);
    return { saved: true };
  }
  return { saved: false };
}

/** The line "Saved" or "No key saved" under a secret field (the secret itself is never shown). */
export const secretState = (st: SettingsStore, id: string): string =>
  st.secretSaved(id) ? tr("setSecretSaved") : tr("setSecretNone");

type Bool = { [K in keyof Settings]-?: Settings[K] extends boolean ? K : never }[keyof Settings];

/** A switch for a setting that is on or off; the key is checked at compile time to be a boolean setting. */
export function toggle(
  id: Bool,
  category: Category,
  name: Key,
  brief: Key,
  desc?: Key,
  more: { visible?: (st: SettingsStore) => boolean } = {},
): SettingSpec {
  const set = <K extends Bool>(key: K, v: boolean): Pick<Settings, K> => ({ [key]: v }) as Pick<Settings, K>;
  return {
    id,
    category,
    name,
    brief,
    desc: desc && (() => tr(desc)),
    keys: [id],
    type: "toggle",
    get: (s) => s[id],
    set: (v) => set(id, v),
    ...more,
  };
}
