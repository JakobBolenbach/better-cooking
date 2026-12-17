// The pages besides the overview and what the host gives them (shopping list, meal plan, what can I cook). App renders `SubPage` for
// them, so a new page adds its props here and a branch in `SubPage`, not in App.
import { useRef } from "preact/hooks";
import type { ListFile } from "../listNoteResolve";
import type { PlanEdit } from "../planEdit";
import type { ShoppingEdit } from "../shoppingEdit";
import type { RecipeView } from "../types";
import { pageLabelKey, type Page } from "./pages";
import { tr } from "../i18n";
import type { PlanUi } from "./planUi";
import { ListConflict } from "./listConflict";
import { PlanPage } from "./planPage";
import { ShoppingPage } from "./shoppingPage";
import type { Contributions } from "../listRecipes";
import type { SettingsStore } from "../settingsStore";
import type { SettingsStart } from "../settingsCategories";
import type { ShoppingUi } from "./shoppingUi";
import { SetupPage, type SetupPageProps } from "./setupPage";
import { SettingsPage } from "./settingsPage";
import { CookPage } from "./cookPage";
import { DEFAULTS } from "../settings";
import { StoresPage } from "./storesPage";
import { ShopPlanPage } from "./shopPlanPage";
import type { RouteKit } from "./shopPlanRoute";
import type { ShopPlanUi } from "./shopPlanUi";
import type { StoresResult, StoresUi } from "./storesUi";
import type { StoresEdit } from "../storesEdit";
import type { CookIdeasApi } from "./cookIdeas";
import type { AiKind } from "../aiChoice";
import type { AiChoiceApi } from "./aiPicker";
import type { PricesApi } from "../fetchProgress";
import type { NearApi } from "../nearApi";
import type { MigrateApi } from "../migrateService";
import { CardsPage } from "./cardsPage";
import type { CardsApi, CardsUi } from "./cardsUi";
import type { ReceiptSession } from "../receiptSession";
import { clampMax } from "../shopMaxNotice";
import { shopSettingsOf } from "../shopPlanItems";
import { ReceiptsPage } from "./receiptsPage";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { ReceiptHistoryPage } from "./receiptHistoryPage";
import type { ReceiptHistoryApi } from "./receiptHistoryUi";
import type { ReceiptDraft } from "../receiptsService";

/** What the host (Obsidian view or preview) gives the pages: the notes' text, the changes and the notes themselves. */
export interface SubPageProps {
  /** The options of the page "Settings" (#250). */
  settings?: SettingsStore;
  settingsStart?: SettingsStart;
  /** The price comparison is on (ADR 0020, setting "Experimental: price comparison and shopping plan"): the buttons "Plan" and "Stores & prices" and their pages exist only then. */
  priceComparison?: boolean;
  /** Esc on the page Settings goes back one level; the page tells the App how. */
  registerSettingsBack?: (back: (() => void) | null) => void;
  /** Esc in the review of a receipt goes back to the import step; the page tells the App how. */
  registerReceiptsBack?: (back: (() => void) | null) => void;
  /** Text of the Stores note ("" without one) and what the page "Stores & prices" changes in it (src/storesEdit.ts). */
  stores: string;
  /** Text of the fetched-prices note per chain id (the shopping plan reads them, src/fetchedRows.ts). */
  catalogs?: Record<string, string>;
  /** The switch to prices per chain (#327): the plan for the banner and the run. Unset without a plugin. */
  migration?: MigrateApi;
  /** "Fetch prices" (#238): the run, its progress and the first-run notice. Unset without a plugin. */
  prices?: PricesApi;
  /** The map and the link of the route on the page "Shopping plan" (#337). */
  routeKit?: RouteKit;
  /** What the last radius search answered per chain (src/searchState.ts), for the plan's candidate rule (3). */
  searchRecord?: unknown;
  /** "Where do you shop?" (#330): place, radius search, stops and map. Unset without a plugin. */
  near?: NearApi;
  onStoresEdit: (edit: StoresEdit) => Promise<StoresResult>;
  onOpenStoresNote: () => void;
  /** Text of the shopping list note ("" without one), and what the page changes in it (src/shoppingEdit.ts). */
  shopping: string;
  /** What the recipes bring to the list, for the amount per recipe (src/listRecipes.ts); asked for only when the page is shown. Unset: none. */
  listRecipes?: () => Contributions;
  /** The titles of all recipes of the vault, to read old list lines whole. Unset: none. */
  recipeTitles?: () => ReadonlySet<string>;
  /** Resolves to false when the note could not be changed. */
  onShoppingEdit: (edit: ShoppingEdit) => Promise<boolean>;
  /** The notes themselves, for power users. */
  onOpenShoppingNote: () => void;
  /** Two notes have entries for a list: they, the one in use first (undefined without a conflict), and the user's choice (a path). */
  conflict?: { shopping?: ListFile[]; plan?: ListFile[]; stores?: ListFile[] };
  onChooseList?: (kind: "shopping" | "plan" | "stores", path: string) => void;
  onOpenPlanNote: () => void;
  /** Text of the meal plan note, and what the page changes in it (src/planEdit.ts); adding goes through `onPlan`. */
  plan: string;
  /** Resolves to true when the note changed. */
  onPlanEdit: (edit: PlanEdit) => Promise<boolean>;
  /** The week starting on this day to the shopping list. */
  onPlanShopping: (start: string) => void;
  onPlanExport: () => void;
  /** A recipe to the shopping list for a factor of its servings, without the lines in `skip` (keys "group-line"). */
  onShop: (path: string, factor: number, skip: string[]) => void;
  /** The loyalty cards (page "Cards", #238). */
  cards?: CardsApi;
  /** The receipts (page "Receipts", ADR 0014). */
  receipts?: ReceiptsApi;
  /** The purchase history (page "Purchase history", ADR 0014), read only. */
  receiptHistory?: ReceiptHistoryApi;
  /** The year the purchase history opens on (the browser preview only). */
  receiptHistoryYear?: number;
  /** The item the purchase history opens on, by its key (the browser preview only). */
  receiptHistoryItem?: string;
  /** The review the page "Receipts" opens on (the browser preview only; the plugin starts at the import). */
  receiptsStart?: ReceiptDraft;
  /** The files the page "Receipts" starts a run of several receipts on (the preview only). */
  receiptsStartFiles?: PickedFile[];
  /** The choice of the own AI at an action, per kind (ADR 0022); unset without a plugin (then the plugin's own rule applies). */
  aiChoice?: (kind: AiKind) => AiChoiceApi;
  /** "Suggest recipes" on the page "What can I cook?" (#249, #593); unset without an own AI. */
  cookIdeas?: CookIdeasApi;
  /** Plans a recipe on a day for a factor of its servings; `onPage`: from the meal plan page. */
  onPlan: (path: string, date: string, factor: number, onPage?: boolean) => void;
}

/** What the App holds for the pages and gives them. */
export interface SubPageState {
  /** All recipes, the originals (for choosing) and the search over them. */
  recipes: RecipeView[];
  originals: RecipeView[];
  searchPaths: (q: string) => string[];
  shoppingUi: ShoppingUi;
  planUi: PlanUi;
  storesUi: StoresUi;
  shopPlanUi: ShopPlanUi;
  /** Shows another page. */
  onPage: (page: Page) => boolean;
  /** Opens the page "Settings" on the category "shopping" (the hint of the shopping plan). */
  onSettings: () => void;
  /** Opens "What's new" with every release (the button in the settings). */
  onNews: () => void;
  /** The installed version, for the line "Better Cooking 1.3.0 · What's new" at the end of the settings list. */
  newsVersion?: string;
  cardsUi: CardsUi;
  /** What the page "Receipts" holds for the open view (#601), and the quiet line about a run that goes on (unset: none). */
  receiptsSession: ReceiptSession;
  receiptsHint?: string;
  /** Back from the page "Stores & prices" or "Cards" to the page it was opened from. */
  onLeave: () => void;
  /** The page `onLeave` leads to; its name is the label of Back. */
  leaveTo: Page;
  onRecipe: (path: string) => void;
  onCook: (path: string) => void;
  onBack: () => void;
  /** The first-start guide (page "setup") and the page "Settings" (page "settings", #219, #250): the host's functions, the number of recipes and what happens when it is closed. */
  setup?: SetupPageProps;
}

/** The plan page's stepper and button: the new maximum is worked out from the setting as it is now, not from what the page drew a moment ago. */
const writeMax = (store: SettingsStore | undefined, next: (current: number) => number) =>
  store?.save({ shopMaxStores: clampMax(next(shopSettingsOf(store.settings()).maxStores)) });

export function SubPage(p: { page: Exclude<Page, "overview"> } & SubPageProps & SubPageState) {
  const key = pageLabelKey(p.leaveTo);
  const backLabel = key ? tr(key) : undefined;
  /** The files dropped on the purchase history, on their way to the import step. */
  const dropped = useRef<PickedFile[] | undefined>();
  if (p.page !== "receipts") dropped.current = undefined;
  if (p.page === "setup") return p.setup ? <SetupPage {...p.setup} /> : null;
  if (p.page === "settings")
    return p.setup && p.settings ? (
      <SettingsPage
        {...p.setup}
        store={p.settings}
        initial={p.settingsStart}
        registerBack={p.registerSettingsBack}
        onStores={() => p.onPage("stores")}
        onNews={p.onNews}
        version={p.newsVersion}
        onCards={p.cards ? () => p.onPage("cards") : undefined}
        onReceipts={p.receipts ? () => p.onPage("receipts") : undefined}
        receiptsHint={p.receiptsHint}
        onHistory={p.receiptHistory ? () => p.onPage("receiptHistory") : undefined}
      />
    ) : null;
  if (p.page === "shopPlan")
    return (
      <ShopPlanPage
        shopping={p.shopping}
        stores={p.stores}
        catalogs={p.catalogs}
        prices={p.prices}
        migration={p.migration}
        onEdit={p.onStoresEdit}
        settings={p.settings?.settings() ?? DEFAULTS}
        onMaxStores={p.settings ? (next) => writeMax(p.settings, next) : undefined}
        ui={p.shopPlanUi}
        sheet={p.shoppingUi.sheet}
        onSheet={p.shoppingUi.setSheet}
        onList={() => {
          // The list opens in the sort by store; where no plan can be shown there it falls back to the categories (the choice stays remembered).
          p.shoppingUi.setSort("store");
          p.onPage("shopping");
        }}
        routeKit={p.routeKit}
        searchRecord={p.searchRecord}
        conflict={
          <>
            {p.conflict?.shopping && (
              <ListConflict
                kind="shopping"
                files={p.conflict.shopping}
                onChoose={(f) => p.onChooseList?.("shopping", f)}
              />
            )}
            {p.conflict?.stores && (
              <ListConflict kind="stores" files={p.conflict.stores} onChoose={(f) => p.onChooseList?.("stores", f)} />
            )}
          </>
        }
        onStores={() => p.onPage("stores")}
        onNear={() => {
          p.storesUi.setNearFocus(true);
          p.onPage("stores");
        }}
        onFixStore={(chain) => {
          p.storesUi.setStopFocus(chain);
          p.onPage("stores");
        }}
        onSettings={p.setup && p.settings ? p.onSettings : undefined}
        onBack={p.onLeave}
        backLabel={backLabel}
      />
    );
  if (p.page === "stores")
    return (
      <StoresPage
        text={p.stores}
        shopping={p.shopping}
        catalogs={p.catalogs}
        prices={p.prices}
        near={p.near}
        migration={p.migration}
        onEdit={p.onStoresEdit}
        ui={p.storesUi}
        onOpenNote={p.onOpenStoresNote}
        conflict={
          p.conflict?.stores && (
            <ListConflict kind="stores" files={p.conflict.stores} onChoose={(f) => p.onChooseList?.("stores", f)} />
          )
        }
        onBack={p.onLeave}
        backLabel={backLabel}
      />
    );
  if (p.page === "cards")
    return p.cards ? <CardsPage api={p.cards} ui={p.cardsUi} onBack={p.onLeave} backLabel={backLabel} /> : null;
  if (p.page === "receiptHistory")
    return p.receiptHistory ? (
      <ReceiptHistoryPage
        api={p.receiptHistory}
        receiptsHint={p.receiptsHint}
        startYear={p.receiptHistoryYear}
        startItem={p.receiptHistoryItem}
        registerBack={p.registerReceiptsBack}
        drop={p.receipts?.drop}
        onImport={
          p.receipts
            ? (files) => {
                // Only a navigation that was done takes the file along; one that was refused leaves nothing behind.
                if (p.onPage("receipts")) dropped.current = files;
              }
            : undefined
        }
        onBack={p.onLeave}
        backLabel={backLabel}
      />
    ) : null;
  if (p.page === "receipts")
    return p.receipts ? (
      <ReceiptsPage
        api={p.receipts}
        session={p.receiptsSession}
        start={p.receiptsStart}
        startFiles={p.receiptsStartFiles}
        registerBack={p.registerReceiptsBack}
        onBack={p.onLeave}
        onHistory={p.receiptHistory ? () => p.onPage("receiptHistory") : undefined}
        takeDropped={() => {
          const files = dropped.current;
          dropped.current = undefined;
          return files;
        }}
        backLabel={backLabel}
      />
    ) : null;
  if (p.page === "cook")
    return (
      <CookPage
        recipes={p.originals}
        onRecipe={p.onRecipe}
        onShop={p.onShop}
        ideas={p.cookIdeas}
        aiChoice={p.aiChoice?.("cook")}
        onBack={p.onBack}
      />
    );
  if (p.page === "shopping")
    return (
      <ShoppingPage
        text={p.shopping}
        known={p.listRecipes}
        titles={p.recipeTitles}
        onEdit={p.onShoppingEdit}
        ui={p.shoppingUi}
        onOpenNote={p.onOpenShoppingNote}
        onCards={p.cards ? () => p.onPage("cards") : undefined}
        onReceipts={p.receiptHistory ? () => p.onPage("receiptHistory") : undefined}
        conflict={
          p.conflict?.shopping && (
            <ListConflict
              kind="shopping"
              files={p.conflict.shopping}
              onChoose={(f) => p.onChooseList?.("shopping", f)}
            />
          )
        }
        plan={
          p.priceComparison
            ? {
                stores: p.stores,
                catalogs: p.catalogs,
                searchRecord: p.searchRecord,
                settings: p.settings?.settings() ?? DEFAULTS,
                ui: p.shopPlanUi,
                prices: p.prices,
                onEdit: p.onStoresEdit,
              }
            : undefined
        }
        onStores={p.priceComparison ? () => p.onPage("stores") : undefined}
        onPlan={
          p.priceComparison
            ? () => {
                // Opening the plan by this button is the one thing that may start an automatic fetch (ADR 0012 "When"); Back and Esc never do.
                void p.prices?.auto();
                p.onPage("shopPlan");
              }
            : undefined
        }
        onBack={p.onBack}
      />
    );
  return (
    <PlanPage
      text={p.plan}
      recipes={p.recipes}
      pickable={p.originals}
      search={p.searchPaths}
      ui={p.planUi}
      onEdit={p.onPlanEdit}
      onAdd={(path, date) => p.onPlan(path, date, 1, true)}
      onRecipe={p.onRecipe}
      onCook={p.onCook}
      onShopping={p.onPlanShopping}
      onExport={p.onPlanExport}
      onOpenNote={p.onOpenPlanNote}
      conflict={
        p.conflict?.plan && (
          <ListConflict kind="plan" files={p.conflict.plan} onChoose={(f) => p.onChooseList?.("plan", f)} />
        )
      }
      onBack={p.onBack}
    />
  );
}
