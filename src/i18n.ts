// UI language: English by default, German when Obsidian runs in German (issue #2).
// Strings live in src/strings/ (one file per language), not in the components. Pure module without Obsidian; main.ts sets the language on load.
// Translations are looked up when text is shown, never at import time, so module constants hold keys, not text.

import { de as base, type Key as BaseKey } from "./strings/de";
import { en as baseEn } from "./strings/en";
import { deleteDe } from "./strings/deleteDe";
import { deleteEn } from "./strings/deleteEn";
import { editDe } from "./strings/editDe";
import { editEn } from "./strings/editEn";
import { feedbackDe } from "./strings/feedbackDe";
import { feedbackEn } from "./strings/feedbackEn";
import { reviewDe } from "./strings/reviewDe";
import { reviewEn } from "./strings/reviewEn";
import { whatsNewDe } from "./strings/whatsNewDe";
import { whatsNewEn } from "./strings/whatsNewEn";
import { setupDe } from "./strings/setupDe";
import { setupEn } from "./strings/setupEn";
import { cookDe } from "./strings/cookDe";
import { aiPickDe } from "./strings/aiPickDe";
import { pictureDe } from "./strings/pictureDe";
import { aiPickEn } from "./strings/aiPickEn";
import { pictureEn } from "./strings/pictureEn";
import { cookEn } from "./strings/cookEn";
import { aisleDe } from "./strings/aisleDe";
import { aisleEn } from "./strings/aisleEn";
import { listPlanDe } from "./strings/listPlanDe";
import { listPlanEn } from "./strings/listPlanEn";
import { planShortDe } from "./strings/planShortDe";
import { planShortEn } from "./strings/planShortEn";
import { planChoiceDe } from "./strings/planChoiceDe";
import { planChoiceEn } from "./strings/planChoiceEn";
import { storesDe } from "./strings/storesDe";
import { storesEn } from "./strings/storesEn";
import { shopPlanDe } from "./strings/shopPlanDe";
import { shopPlanEn } from "./strings/shopPlanEn";
import { settingsPageDe } from "./strings/settingsPageDe";
import { settingsPageEn } from "./strings/settingsPageEn";
import { cardsDe } from "./strings/cardsDe";
import { cardsEn } from "./strings/cardsEn";
import { receiptsDe } from "./strings/receiptsDe";
import { receiptsEn } from "./strings/receiptsEn";
import { receiptsAiDe } from "./strings/receiptsAiDe";
import { receiptsAiEn } from "./strings/receiptsAiEn";
import { receiptsBatchDe } from "./strings/receiptsBatchDe";
import { receiptsBatchEn } from "./strings/receiptsBatchEn";
import { videoDe } from "./strings/videoDe";
import { videoEn } from "./strings/videoEn";
import { fetchDe } from "./strings/fetchDe";
import { fetchEn } from "./strings/fetchEn";
import { mapDe } from "./strings/mapDe";
import { mapEn } from "./strings/mapEn";
import { routeDe } from "./strings/routeDe";
import { routeEn } from "./strings/routeEn";
import { nearDe } from "./strings/nearDe";
import { nearEn } from "./strings/nearEn";
import { migrateDe } from "./strings/migrateDe";
import { migrateEn } from "./strings/migrateEn";
import { moveDe } from "./strings/moveDe";
import { moveEn } from "./strings/moveEn";

// Strings of larger features live in their own files and are merged here (src/strings/de.ts is over its budget).
const de = {
  ...base,
  ...deleteDe,
  ...editDe,
  ...feedbackDe,
  ...reviewDe,
  ...whatsNewDe,
  ...setupDe,
  ...cookDe,
  ...pictureDe,
  ...aiPickDe,
  ...aisleDe,
  ...listPlanDe,
  ...planShortDe,
  ...planChoiceDe,
  ...storesDe,
  ...shopPlanDe,
  ...settingsPageDe,
  ...cardsDe,
  ...receiptsDe,
  ...receiptsAiDe,
  ...receiptsBatchDe,
  ...videoDe,
  ...fetchDe,
  ...mapDe,
  ...routeDe,
  ...nearDe,
  ...migrateDe,
  ...moveDe,
};
const en: Record<Key, string> = {
  ...baseEn,
  ...deleteEn,
  ...editEn,
  ...feedbackEn,
  ...reviewEn,
  ...whatsNewEn,
  ...setupEn,
  ...cookEn,
  ...pictureEn,
  ...aiPickEn,
  ...aisleEn,
  ...listPlanEn,
  ...planShortEn,
  ...planChoiceEn,
  ...storesEn,
  ...shopPlanEn,
  ...settingsPageEn,
  ...cardsEn,
  ...receiptsEn,
  ...receiptsAiEn,
  ...receiptsBatchEn,
  ...videoEn,
  ...fetchEn,
  ...mapEn,
  ...routeEn,
  ...nearEn,
  ...migrateEn,
  ...moveEn,
};
export type Key =
  | BaseKey
  | keyof typeof deleteDe
  | keyof typeof moveDe
  | keyof typeof editDe
  | keyof typeof feedbackDe
  | keyof typeof reviewDe
  | keyof typeof whatsNewDe
  | keyof typeof setupDe
  | keyof typeof cookDe
  | keyof typeof pictureDe
  | keyof typeof aiPickDe
  | keyof typeof aisleDe
  | keyof typeof listPlanDe
  | keyof typeof planShortDe
  | keyof typeof planChoiceDe
  | keyof typeof storesDe
  | keyof typeof shopPlanDe
  | keyof typeof settingsPageDe
  | keyof typeof videoDe
  | keyof typeof cardsDe
  | keyof typeof receiptsDe
  | keyof typeof receiptsAiDe
  | keyof typeof receiptsBatchDe
  | keyof typeof fetchDe
  | keyof typeof mapDe
  | keyof typeof routeDe
  | keyof typeof nearDe
  | keyof typeof migrateDe;

export type Lang = "en" | "de";

const STRINGS: Record<Lang, Record<Key, string>> = { de, en };
let current: Lang = "en";

/** Obsidian language code (e.g. "de", "en", "de-AT") to a supported language; unknown → English. */
export function toLang(code: string | null | undefined): Lang {
  return (code ?? "").toLowerCase().startsWith("de") ? "de" : "en";
}

/** Setting "Language": "auto" follows Obsidian, otherwise a fixed language. */
export type LanguageSetting = "auto" | Lang;
/** Setting "Language of new notes": "ui" follows the interface language. */
export type NoteLangSetting = "ui" | Lang;

export const LANGUAGE_SETTINGS: readonly LanguageSetting[] = ["auto", "de", "en"];
export const NOTE_LANG_SETTINGS: readonly NoteLangSetting[] = ["ui", "de", "en"];

/** The interface language for the setting and Obsidian's own language code. */
export const resolveLanguage = (setting: LanguageSetting, obsidian: string | null | undefined): Lang =>
  setting === "auto" ? toLang(obsidian) : setting;

/** The language of notes the plugin writes for the setting and the interface language. */
export const resolveNoteLang = (setting: NoteLangSetting, ui: Lang): Lang => (setting === "ui" ? ui : setting);

export function setLanguage(code: string | null | undefined): void {
  current = toLang(code);
}

export function language(): Lang {
  return current;
}

/** Text for a key in a language (not the interface's, e.g. for what is written into notes); `{name}` placeholders are filled from vars. */
export function trIn(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  const s = STRINGS[lang][key] ?? de[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Text for a key in the current language; `{name}` placeholders are filled from vars. */
export function tr(key: Key, vars?: Record<string, string | number>): string {
  return trIn(current, key, vars);
}

/** Locale for dates and times in the UI (or in the language of a note). */
export function locale(lang: Lang = current): string {
  return lang === "de" ? "de-DE" : "en-GB";
}

/** The decimal separator of a language: "," in German, "." in English. */
export const decimalSeparator = (lang: Lang = current): string => (lang === "de" ? "," : ".");

/**
 * A number with one separator and exactly three digits after it, not starting with 0 ("1.000", "1,500", "12.500"), is
 * ambiguous: a thousands group or a decimal ("0,125" never is a thousands group). It is not rewritten for display unless the
 * caller knows it is a decimal (`asDecimal`); `readNumber` decides for amounts with a unit.
 */
export const AMBIGUOUS_NUMBER = /^[1-9]\d{0,2}[.,]\d{3}$/;

/** Decimal numbers in a text with the separator of a language ("1,5 l" → "1.5 l"); ambiguous ones and other numbers stay as written. */
export function localizeNumbers(text: string, lang: Lang = current, asDecimal = false): string {
  return text.replace(/\d+[.,]\d+/g, (n) => {
    if (AMBIGUOUS_NUMBER.test(n)) {
      if (!asDecimal) return n;
      // "1,500" read as a decimal is 1.5 (not "1.500", which would read as a thousands group).
      return String(Number(n.replace(",", "."))).replace(".", decimalSeparator(lang));
    }
    return n.replace(/[.,]/, decimalSeparator(lang));
  });
}

/** Date YYYY-MM-DD for display, e.g. "24.11.2026" or "24 Nov 2026"; other input as it is. */
export function formatDate(iso: string, lang: Lang = current): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  if (lang === "de") return `${m[3]}.${m[2]}.${m[1]}`;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
