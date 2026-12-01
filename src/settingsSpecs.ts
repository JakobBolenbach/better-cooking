// The definition of all settings: the list the tab and the view are drawn from (#250). Order is the order on screen.
import type { Category } from "./settingsCategories";
import type { SettingSpec } from "./settingsSpec";
import { APP_SPECS } from "./settingsSpecsApp";
import { IMPORT_SPECS } from "./settingsSpecsImport";

export const SETTING_SPECS: readonly SettingSpec[] = [...IMPORT_SPECS, ...APP_SPECS];

/** The settings of a category in screen order. */
export const specsIn = (category: Category): SettingSpec[] => SETTING_SPECS.filter((s) => s.category === category);
