// Pages of the view besides the overview (the start page). The navigation (sidebar, list sheet) is built from
// SUBPAGES, so a new page only needs an entry here and a branch where App renders the page. The first-start guide
// ("setup") is a page too, but has no entry in the navigation: it opens by itself, by a command, by a button in the settings
// and by the row of the page "settings" (#219, #250: all options and one step of the guide at a time), which has its own row below the lists.
// The page "stores" (Stores & prices, #238) has no navigation entry either: a button on the shopping list and one in the settings open it,
// and Back and Esc lead to the page it was opened from. The page "shopPlan" (Shopping plan, #238) is opened by a button on the shopping list;
// Back and Esc lead there. The page "receipts" (Receipts, ADR 0014) has no navigation entry: a command and a button in the settings of the shopping list open it; Back and Esc lead to the page it was opened from. The page "receiptHistory" (Purchase history, ADR 0014) has no navigation entry: a chip on the shopping list (also with the price comparison off), a button in the settings, the saved step of the page "Receipts" and a command open it; Back and Esc lead to the page it was opened from.
import type { IconName } from "./icons";
import type { Key } from "../i18n";
import type { EscapeLayer } from "./keyboard";
import { pageAllowed } from "../priceSwitch";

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
const LABEL: Record<Page, Key | undefined> = {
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
};
export const pageLabelKey = (p: Page): Key | undefined => LABEL[p];

/** Pages Back leads away from to the page they were opened from (several ways in: a button, the sidebar, a command, the settings tab). */
const TRACKED: readonly Page[] = ["stores", "cards", "receipts", "receiptHistory", "shopPlan"];
export type Origins = Partial<Record<Page, Page>>;

/** Where each tracked page was opened from, after a move from `from` to `to`: every way into a tracked page records it anew, so none is stale. */
export function enterPage(origins: Origins, from: Page, to: Page): Origins {
  const target = canonicalPage(to);
  if (!TRACKED.includes(target) || canonicalPage(from) === target) return origins;
  // A move to the page the one left was opened from (the saved step's "Purchase history" after "Add a receipt") is a way back, not a new way in: no loop.
  if (origins[canonicalPage(from)] === target) return origins;
  return { ...origins, [target]: canonicalPage(from) };
}

/** The page Back leads to from `page`: where it was opened from, the shopping list if that is not known or not available (price comparison off). */
export function backTarget(origins: Origins, page: Page, priceOn: boolean): Page {
  return pageAllowed(origins[canonicalPage(page)] ?? "shopping", priceOn);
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
 * the question, opened item and price sheet of the shopping list, the open timer list, the open card and its dialog on the page Cards). "dialog" belongs to the recipe and goes with it. The timers
 * themselves are no layer: they run on and stay in their bubble.
 */
export const CLOSED_BY_PAGE_CHANGE = [
  "attempt",
  "news",
  "view",
  "import",
  "timers",
  "cooking",
  "recipe",
  "priceSheet",
  "ask",
  "details",
  "planDialog",
  "undo",
  "storesForm",
  "cards",
] as const satisfies readonly EscapeLayer[];
/** A layer a page change closes; the host (App) must give a closer for each (usePageNav's `close` is a record over these, so a layer without one does not compile). */
export type PageClosed = (typeof CLOSED_BY_PAGE_CHANGE)[number];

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
