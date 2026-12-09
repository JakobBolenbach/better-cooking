// Pages of the view besides the overview (the start page). The navigation (sidebar, list sheet) is built from
// SUBPAGES, so a new page only needs an entry here and a branch where App renders the page. The first-start guide
// ("setup") is a page too, but has no entry in the navigation: it opens by itself, by a command, by a button in the settings
// and by the row of the page "settings" (#219, #250: all options and one step of the guide at a time), which has its own row below the lists.
// The page "stores" (Stores & prices, #238) has no navigation entry either: a button on the shopping list and one in the settings open it,
// and Back and Esc lead to the page it was opened from. The page "shopPlan" (Shopping plan, #238) is opened by a button on the shopping list;
// Back and Esc lead there. The page "receipts" (Receipts, ADR 0014) has no navigation entry: a command and a button in the settings of the shopping list open it; Back and Esc lead to the page it was opened from. The page "receiptHistory" (Purchase history, ADR 0014) has no navigation entry either: a button on the page "Stores & prices" and a command open it; Back and Esc lead to the page it was opened from.
import type { IconName } from "./icons";
import type { Key } from "../i18n";
import type { EscapeLayer } from "./keyboard";

/** "change" is the old name of "settings" (#219, #250); a request for it shows the page "settings". */
export type Page =
  | "overview"
  | "shopping"
  | "plan"
  | "cook"
  | "cards"
  | "receipts"
  | "receiptHistory"
  | "setup"
  | "settings"
  | "stores"
  | "shopPlan"
  | "change";

/** The name of the page Back leads to, for the label next to the arrow; none for a page without a name of its own (the setup guide). */
export function pageLabelKey(p: Page): Key | undefined {
  return {
    overview: "appName",
    shopping: "pageShopping",
    plan: "pagePlan",
    cook: "pageCook",
    cards: "pageCards",
    receipts: "pageReceipts",
    receiptHistory: "pageReceiptHistory",
    settings: "settingsTitle",
    change: "settingsTitle",
    stores: "storesPageTitle",
    shopPlan: "shopPlanTitle",
    setup: undefined,
  }[p] as Key | undefined;
}

export const canonicalPage = (p: Page): Page => (p === "change" ? "settings" : p);

export interface SubPage {
  id: Exclude<
    Page,
    "overview" | "cards" | "receipts" | "receiptHistory" | "setup" | "settings" | "stores" | "shopPlan" | "change"
  >;
  icon: IconName;
  label: Key;
}

export const SUBPAGES: SubPage[] = [
  { id: "shopping", icon: "wagen", label: "pageShopping" },
  { id: "plan", icon: "kalender", label: "pagePlan" },
  { id: "cook", icon: "kuehlschrank", label: "pageCook" },
];

/** Ask the view to show a page (a notice button, a command). A new `id` is a new request. */
export interface GoTo {
  page: Page;
  id: number;
  /** Open this recipe on the page (a notification of a timer). */
  recipe?: string;
}

/** The dialog open on the meal plan page: pick a recipe for a day, or pick another day for an entry. */
export type PlanDialog =
  { kind: "add"; date: string } | { kind: "move"; date: string; raw: string; nth: number; title: string };

/** A removed entry the page offers to put back: its lines, where it was, and its name for the announcement. */
export interface PlanUndo {
  date: string;
  lines: string[];
  after?: { raw: string; nth: number };
  title: string;
}

/**
 * Layers a page change closes: everything that lies above a page, because the page has to be visible afterwards
 * (a recipe, cooking mode, the attempt dialog, the lists sheet, the import dialog, the dialog of the meal plan page, and
 * the question and opened item of the shopping list, the open timer list, the open card and its dialog on the page Cards). "dialog" belongs to the recipe and goes with it. The timers
 * themselves are no layer: they run on and stay in their bubble.
 */
export const CLOSED_BY_PAGE_CHANGE: readonly EscapeLayer[] = [
  "attempt",
  "news",
  "view",
  "import",
  "timers",
  "cooking",
  "recipe",
  "ask",
  "details",
  "planDialog",
  "undo",
  "storesForm",
  "cards",
];

/**
 * Does a dialog stop a page change? Only a dialog that is shown and has text the user typed (a note of an attempt, a link
 * to import) does; any other dialog just closes with the change. A dialog for a recipe that is gone is not shown.
 */
export function blocksPageChange(o: {
  attempt: { open: boolean; recipeExists: boolean; dirty: boolean };
  import: { open: boolean; dirty: boolean };
  /** The recipe editor with changes that are not saved. */
  edit?: { open: boolean; dirty: boolean };
  /** A form of the page "Stores & prices" with text the user typed. */
  stores?: { open: boolean; dirty: boolean };
}): boolean {
  return (
    (o.attempt.open && o.attempt.recipeExists && o.attempt.dirty) ||
    (o.import.open && o.import.dirty) ||
    !!(o.edit?.open && o.edit.dirty) ||
    !!(o.stores?.open && o.stores.dirty)
  );
}

/** The page of a request that was not shown yet; `handled` is the id of the last one shown. */
export function pendingGoTo(handled: number, goto: GoTo | undefined): Page | null {
  return goto && goto.id > handled ? goto.page : null;
}
