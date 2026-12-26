// The categories of the page "Settings" in the view and the order of the settings tab (#250), and the settings that are not
// options of the settings. Every key of `Settings` is either a setting in src/settingsSpecs*.ts (each one in a category) or
// "internal" in `SETTING_CATEGORY`; tests/settingsSpec.test.ts fails when a new key is neither, so none is forgotten.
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

/** What the page "Settings" can open on: a category, or the explanation of video reading inside "ai" (ADR 0011). */
export type SettingsStart = Category | "video";

/**
 * The category of every key of `Settings`, or "internal" for a key that has no field in the settings: state of the plugin (seen
 * hints, remembered addresses) and `shopMaxStores`, which the user sets on the plan page only (#705). Exhaustive on purpose: a new key does not compile until it has a category here, and tests/settingsSpec.test.ts
 * checks that the definitions in src/settingsSpecs*.ts agree with it.
 */
export const SETTING_CATEGORY: Record<keyof Settings, Category | "internal"> = {
  folder: "recipes",
  folderAuto: "internal",
  moveUnfinished: "internal",
  mode: "look",
  palette: "look",
  openOnStartup: "advanced",
  showWhatsNew: "advanced",
  list: "internal",
  setupSeen: "internal",
  processor: "ai",
  readWebsitesLocally: "ai",
  instantFirstVersion: "ai",
  language: "look",
  noteFormat: "recipes",
  fieldNames: "recipes",
  shoppingList: "shopping",
  stores: "shopping",
  storesNote: "shopping",
  shopMaxStores: "internal",
  shopStoreCost: "shopping",
  shopKmCost: "shopping",
  shopMinSaving: "shopping",
  shopAppPrices: "shopping",
  shopReference: "shopping",
  shopOldDays: "shopping",
  shopExperimental: "shopping",
  cardsNote: "shopping",
  receiptsFolder: "shopping",
  keepReceiptOriginal: "shopping",
  mealPlan: "plan",
  extraProperties: "recipes",
  routine: "ai",
  repo: "ai",
  aiProvider: "ai",
  aiEndpoint: "ai",
  aiModel: "ai",
  aiPreset: "ai",
  aiPictures: "ai",
  aiImageModel: "ai",
  aiPicturesFor: "ai",
  aiProfiles: "ai",
  aiDefault: "ai",
  findPhotos: "ai",
  cookingTapHintSeen: "internal",
  shopCostsReset: "internal",
  shopKmCostBack: "internal",
  timerPhoneHintSeen: "internal",
  syncWhileImporting: "ai",
  jobs: "ai",
  coverUrls: "internal",
  listRecipes: "internal",
};

/** The guided changes of the first-start guide (#219) shown at the top of a category, in order. */
export const GUIDED: Partial<Record<Category, readonly ChangeStep[]>> = {
  ai: ["ai", "imports"],
  recipes: ["recipes"],
};
