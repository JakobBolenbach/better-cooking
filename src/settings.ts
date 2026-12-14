// Settings of Better Cooking: data model and defaults. The page in Obsidian's settings is src/settingsTab.ts.
import { DEFAULT_FOLDER } from "./folder";
import type { Job, ColorMode, Palette } from "./types";
import { DEFAULT_REPO, DEFAULT_ROUTINE, type Processor } from "./processor";
import type { LanguageSetting, NoteLangSetting } from "./i18n";
import type { AiProvider } from "./ai";
import type { AiPictures } from "./aiImage";
import type { AiProfile } from "./aiProfiles";
import type { ListRecipes } from "./listRecipes";
import { DEFAULT_SHOP_SETTINGS } from "./shopPrices";

export interface Settings {
  /** Folder with the recipe notes, as Obsidian stores it ("" = top level). Used only while `folderAuto` is false. */
  folder: string;
  /** The recipe folder is the automatic place of the layout (ADR 0015: `Better Cooking/Recipes` or `Recipes`); `folder` is then ignored. A user choice, not a vault fact; false for a data.json that lacks it. */
  folderAuto: boolean;
  /** The move of the notes into `Better Cooking/` was started and not finished (ADR 0015, the Stores note and `Prices/` as one pair): the old path of the prices folder; "" when no move is open. Price fetches are refused while it is set. */
  moveUnfinished: string;
  mode: ColorMode;
  palette: Palette;
  openOnStartup: boolean;
  /** Tell once what is new after an update (#196). The seen version is per device in the local storage, not here. */
  showWhatsNew: boolean;
  list?: string;
  /** Version of the first-start guide (src/setup.ts) that the user finished or skipped; 0: never. In data.json, so a second device does not show it again (#195). */
  setupSeen: number;
  processor: Processor;
  /** Read recipe websites in the plugin (schema.org); off: prefer the processor if one is set up. */
  readWebsitesLocally: boolean;
  /** Social media link: write a first version from the post at once, also with Claude or GitHub chosen on purpose (#133). */
  instantFirstVersion: boolean;
  /** Interface language: "auto" follows Obsidian (issue #77). */
  language: LanguageSetting;
  /** Language of the field names, values and sections the plugin writes, and of what it writes into list notes ("ui": like the interface; reading accepts both). */
  noteFormat: NoteLangSetting;
  /** Own field names, one "fieldId: name" per line (makeNoteFormat). */
  fieldNames: string;
  /** Path of the shopping list note; "" = "<Shopping list>.md" at the top of the vault (issue #7). */
  shoppingList: string;
  /** Stores for the shopping list, one "Store: word, word" per line (issue #12). */
  stores: string;
  /** Path of the Stores note (stores, price book, tips; ADR 0012); "" = "<Stores>.md" next to the shopping list. */
  storesNote: string;
  /** Shopping plan (ADR 0012): most stores, EUR per extra store, EUR per km, app-only prices, days until a regular price is old. */
  shopMaxStores: number;
  shopStoreCost: number;
  shopKmCost: number;
  shopMinSaving: number;
  shopAppPrices: boolean;
  /** Fetch Aldi Nord regular prices as reference prices for items no chain of the plan prices, also without an Aldi Nord store (ADR 0012 D9). */
  shopReference: boolean;
  shopOldDays: number;
  /** The experimental price comparison (ADR 0020): fetching prices, the page "Stores & prices" and the shopping plan. Off unless a saved `true` says otherwise; while off no request for prices, stores, places or map tiles is sent. */
  shopExperimental: boolean;
  /** The one-time reset of the old hidden costs (2 EUR per store, 0.30 EUR per km) to 0 was done (ADR 0016, `migrateSettings`). A new installation starts with true; a data.json without the key is an older one. Seen on any device counts as done. */
  shopCostsReset: boolean;
  /** The one-time set of a saved cost per km of 0 to the new default 0.30 EUR was done (ADR 0016, amendment of 14.12.2026, `migrateSettings`). A new installation starts with true. Seen on any device counts as done. */
  shopKmCostBack: boolean;
  /** Path of the cards note (loyalty cards, ADR 0012); "" = "Kundenkarten.md" / "Loyalty cards.md" next to the shopping list. Synced like every note. */
  cardsNote: string;
  /** Folder of the receipt notes (ADR 0014, ADR 0015); "" = automatic (the layout's place, never written down). Only the move command or the user sets a path. */
  receiptsFolder: string;
  /** The preset of the box "Keep the original with this receipt" in the review (ADR 0014); off by default. */
  keepReceiptOriginal: boolean;
  /** Path of the meal plan note; "" = "<Meal plan>.md" at the top of the vault (issue #11). */
  mealPlan: string;
  /** Lines "name: value" for the frontmatter of new notes (readExtraProperties). */
  extraProperties: string;
  /** ID of the scheduled task "Rezept-Import" (not a secret; the token is in the secret storage). */
  routine: string;
  repo: string;
  /** Own AI (issue #5); the key is in the secret storage. */
  aiProvider: AiProvider;
  aiEndpoint: string;
  aiModel: string;
  /** Which preset of src/aiPresets.ts was chosen; "": none chosen, the settings tab recognises it from provider and address (#197). */
  aiPreset: string;
  /** Pictures for recipes saved from AI ideas (ADR 0013): `ask` asks once about the cost, `on` makes them with the own AI where the provider can, `off` never. */
  aiPictures: AiPictures;
  /** The model that makes the pictures; "": the provider preset's own (src/aiPresets.ts). */
  aiImageModel: string;
  /** The origin of the AI address `aiPictures` and `aiImageModel` were given for; for any other address they do not count (src/aiImage.ts). */
  aiPicturesFor: string;
  /** Search a freely licensed photo on Openverse when the own AI makes no picture (ADR 0013). */
  findPhotos: boolean;
  /**
   * The own AIs the user set up (ADR 0022, src/aiProfiles.ts); the keys are in the secret storage, one per profile.
   * Absent (undefined) only in a data.json from before 1.4: the migration makes the profile `main` from the flat keys
   * above. Once the plugin reads the profiles (ADR 0022 plan step 2) the flat keys are only a mirror of `main` for older
   * versions on other devices; the plugin writes them with every change of a profile (`mirrorOf`).
   */
  aiProfiles?: AiProfile[];
  /** The id of the default profile; a bad value counts as the first profile. */
  aiDefault: string;
  /** The one-time hint on tapping left or right in cooking mode was shown (issue #57). */
  cookingTapHintSeen: boolean;
  /** The one-time hint that timers ring on a phone only while Obsidian is open was shown (issue #58). */
  timerPhoneHintSeen: boolean;
  /** Ask the Git plugin (Obsidian Git) to sync while an import by Claude or GitHub waits for its note (issue #82). */
  syncWhileImporting: boolean;
  /** Open jobs (survive a restart, so "Wird geholt" does not disappear). */
  jobs: Job[];
  /** Address of the cover image last used per recipe note (path → https address), so "Fetch again" loads a new image only when the address changed (issue #63). */
  coverUrls: Record<string, string>;
  /** Per list note and recipe note: how the recipe was added (servings factor, left out ingredients), for the amount per recipe (issue #68). */
  listRecipes: ListRecipes;
}

export const DEFAULTS: Settings = {
  folder: DEFAULT_FOLDER,
  folderAuto: true,
  moveUnfinished: "",
  mode: "system",
  palette: "kitchen",
  openOnStartup: false,
  showWhatsNew: true,
  setupSeen: 0,
  processor: "auto",
  readWebsitesLocally: true,
  instantFirstVersion: true,
  language: "auto",
  noteFormat: "ui",
  fieldNames: "",
  shoppingList: "",
  mealPlan: "",
  shopMaxStores: DEFAULT_SHOP_SETTINGS.maxStores,
  shopStoreCost: DEFAULT_SHOP_SETTINGS.perStoreCost,
  shopKmCost: DEFAULT_SHOP_SETTINGS.perKm,
  shopMinSaving: DEFAULT_SHOP_SETTINGS.minSaving,
  shopAppPrices: DEFAULT_SHOP_SETTINGS.includeAppOnly,
  shopReference: true,
  shopOldDays: DEFAULT_SHOP_SETTINGS.oldAfterDays,
  shopExperimental: false,
  shopCostsReset: true,
  shopKmCostBack: true,
  storesNote: "",
  cardsNote: "",
  receiptsFolder: "",
  keepReceiptOriginal: false,
  stores: "",
  extraProperties: "",
  routine: DEFAULT_ROUTINE,
  repo: DEFAULT_REPO,
  aiProvider: "anthropic",
  aiEndpoint: "",
  aiModel: "",
  aiPreset: "",
  aiPictures: "ask",
  aiImageModel: "",
  aiPicturesFor: "",
  aiProfiles: undefined,
  aiDefault: "",
  findPhotos: true,
  cookingTapHintSeen: false,
  timerPhoneHintSeen: false,
  syncWhileImporting: true,
  jobs: [],
  coverUrls: {},
  listRecipes: {},
};
