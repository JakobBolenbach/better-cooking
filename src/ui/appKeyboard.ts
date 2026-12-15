// The keyboard of the App: which layers can be closed with Esc, in the order they lie over each other (src/ui/keyboard.ts),
// and the shortcuts of cooking mode. Used by src/ui/App.tsx; the layers' open state is the one that rendering uses.
import type { RefObject } from "preact";
import type { MutableRef } from "preact/hooks";
import type { RecipeView } from "../types";
import { nextStep, type Direction } from "../tapZones";
import type { CookingState } from "./useCookingResume";
import type { PlanUi } from "./planUi";
import type { ShoppingUi } from "./shoppingUi";
import type { CardsUi } from "./cardsUi";
import type { StoresUi } from "./storesUi";
import type { Page } from "./pages";
import { useKeyboard, type EscapeHandler } from "./useKeyboard";

export interface AppKeyboard {
  root: RefObject<HTMLElement>;
  searchRef: RefObject<HTMLInputElement>;
  page: Page;
  goPage: (page: Page) => void;
  slash: () => void;
  attempt: { open: boolean; close: () => void };
  /** The dialog of the open recipe (its kind is set while it shows); `guard` answers Esc itself while the editor has unsaved changes. */
  dialog: { open: boolean; close: () => void; guard: MutableRef<(() => boolean) | null> };
  news: { open: boolean; close: () => void };
  view: { open: boolean; close: () => void };
  import: { open: boolean; close: () => void };
  timers: { open: boolean; close: () => void };
  cooking: {
    state: CookingState | null;
    recipe: RecipeView | undefined;
    close: () => void;
    stepTo: (step: number) => void;
  };
  recipe: { open: boolean; close: () => void };
  shoppingUi: ShoppingUi;
  /** An opened item whose line is gone (the note changed) is no layer any more. */
  openRowShown: boolean;
  planUi: PlanUi;
  cardsUi: CardsUi;
  /** Back from the page "Stores & prices" or "Cards" to the page it was opened from. */
  leave: () => void;
  onClearSearch: () => void;
  registerEscape?: (handle: EscapeHandler | null) => void;
  /** The way back one level on the page Settings; null when it is on its list. */
  settingsBack: (() => void) | null;
  /** The way back one level on the page Receipts (the review to the import step) and on the page Purchase history (an open item to the history); null when neither is on such a step. */
  receiptsBack: (() => void) | null;
  storesUi: StoresUi;
}

export function useAppKeyboard(k: AppKeyboard) {
  const { cooking, shoppingUi, planUi, cardsUi, page } = k;
  const { state, recipe } = cooking;
  const stepper =
    state && recipe ? (d: Direction) => cooking.stepTo(nextStep(d, state.step, recipe.steps.length)) : undefined;
  useKeyboard({
    root: k.root,
    searchRef: k.searchRef,
    layers: {
      attempt: [k.attempt.open, k.attempt.close],
      dialog: [k.dialog.open, () => k.dialog.guard.current?.() || k.dialog.close()],
      news: [k.news.open, k.news.close],
      view: [k.view.open, k.view.close],
      import: [k.import.open, k.import.close],
      timers: [k.timers.open, k.timers.close],
      cooking: [!!(cooking.state && cooking.recipe), cooking.close],
      recipe: [k.recipe.open, k.recipe.close],
      priceSheet: [(page === "shopping" || page === "shopPlan") && !!shoppingUi.sheet, () => shoppingUi.setSheet(null)],
      ask: [page === "shopping" && !!shoppingUi.ask, () => shoppingUi.setAsk(null)],
      details: [page === "shopping" && k.openRowShown, () => shoppingUi.setOpenRow(null)],
      planDialog: [!!planUi.dialog && page === "plan", () => planUi.setDialog(null)],
      undo: [!!planUi.undo && page === "plan", () => planUi.setUndo(null)],
      storesForm: [page === "stores" && !!k.storesUi.form, () => k.storesUi.setForm(null)],
      cards: [page === "cards" && !!(cardsUi.shown || cardsUi.dialog), cardsUi.close],
      settingsBack: [page === "settings" && !!k.settingsBack, () => k.settingsBack?.()],
      receiptsBack: [(page === "receipts" || page === "receiptHistory") && !!k.receiptsBack, () => k.receiptsBack?.()],
      page: [
        page !== "overview",
        () =>
          page === "cards" ||
          page === "receipts" ||
          page === "receiptHistory" ||
          page === "stores" ||
          page === "shopPlan"
            ? k.leave()
            : k.goPage("overview"),
      ],
    },
    onClearSearch: k.onClearSearch,
    onSlash: k.slash,
    onStep: stepper,
    registerEscape: k.registerEscape,
  });
}
