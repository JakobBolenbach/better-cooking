// The definition of all settings: the list the tab and the view are drawn from (#250). Order is the order on screen.
import { tr } from "./i18n";
import type { Category } from "./settingsCategories";
import type { SettingSpec } from "./settingsSpec";
import { APP_SPECS } from "./settingsSpecsApp";
import { SHOP_SPECS } from "./settingsSpecsShop";
import { IMPORT_SPECS } from "./settingsSpecsImport";

export const SETTING_SPECS: readonly SettingSpec[] = [...IMPORT_SPECS, ...APP_SPECS, ...SHOP_SPECS];

/** The settings of a category in screen order. */
export const specsIn = (category: Category): SettingSpec[] => SETTING_SPECS.filter((s) => s.category === category);

/** The definition with this id (for the places that draw a setting in their own way: the tab's own rows, the steps of the guide). */
export function specById(id: string): SettingSpec {
  const spec = SETTING_SPECS.find((s) => s.id === id);
  if (!spec) throw new Error(`No setting ${id}`);
  return spec;
}

/** The name of a setting in the language shown. */
export const specName = (id: string): string => tr(specById(id).name);

/** The choices of a setting that is a list, as (value, label). */
export function specOptions(id: string): [value: string, label: string][] {
  const spec = specById(id);
  return spec.type === "select" ? spec.options() : [];
}
