// The categories of the page "Settings" in the view and the order of the settings tab (#250), and the settings that are not
// options of the user. Every key of `Settings` is either a setting in src/settingsSpecs*.ts (each one in a category) or listed
// in `INTERNAL_KEYS`; tests/settingsSpec.test.ts fails when a new key is neither, so none is forgotten.
import type { Key } from "./i18n";
import type { Settings } from "./settings";
import type { ChangeStep } from "./setupChange";

export const CATEGORIES = [
  { id: "ai", name: "catAi", desc: "catAiDesc", icon: "funken" },
  { id: "recipes", name: "catRecipes", desc: "catRecipesDesc", icon: "buch" },
  { id: "shopping", name: "catShopping", desc: "catShoppingDesc", icon: "wagen" },
  { id: "plan", name: "catPlan", desc: "catPlanDesc", icon: "kalender" },
  { id: "cook", name: "catCook", desc: "catCookDesc", icon: "kuehlschrank" },
  { id: "look", name: "catLook", desc: "catLookDesc", icon: "sonne" },
  { id: "advanced", name: "catAdvanced", desc: "catAdvancedDesc", icon: "regler" },
] as const satisfies readonly { id: string; name: Key; desc: Key; icon: string }[];

export type Category = (typeof CATEGORIES)[number]["id"];

/** Keys of `Settings` that no one sets by hand: state of the plugin (open jobs, remembered addresses, seen hints). */
export const INTERNAL_KEYS = [
  "setupSeen",
  "cookingTapHintSeen",
  "timerPhoneHintSeen",
  "jobs",
  "coverUrls",
  "listRecipes",
] as const satisfies readonly (keyof Settings)[];

/** The guided changes of the first-start guide (#219) shown at the top of a category, in order. */
export const GUIDED: Partial<Record<Category, readonly ChangeStep[]>> = {
  ai: ["ai", "imports"],
  recipes: ["recipes"],
};
