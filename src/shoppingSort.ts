// How the open rows of the shopping list page are ordered (#247): by category (the default), by store of the plan (#646, only where a plan can be
// shown: src/shoppingByStore.ts), A to Z or Z to A by the name that is shown. View only: the note is not changed. Pure functions without Obsidian, tested in tests/shoppingSort.test.ts.
import { groupByAisle } from "./aisles";

export const SHOPPING_SORTS = ["aisle", "store", "az", "za"] as const;
export type ShoppingSort = (typeof SHOPPING_SORTS)[number];

/** The sort that is really used: "by store" needs a plan to show, without one the category view stands in (the choice stays remembered). */
export const effectiveSort = (sort: ShoppingSort, planShown: boolean): ShoppingSort =>
  sort === "store" && !planShown ? "aisle" : sort;

/** The remembered choice: a known mode counts; anything else (nothing stored, the old on/off switch, a broken value) is the category view. */
export function parseShoppingSort(value: unknown): ShoppingSort {
  return (SHOPPING_SORTS as readonly unknown[]).includes(value) ? (value as ShoppingSort) : "aisle";
}

/** One collator per language: building one is slower than a sort of a shopping list. */
const COLLATORS = new Map<string, Intl.Collator>();

/** The rows by name, case-insensitive, numbers by value ("2" before "10"), in the language's alphabet; equal names keep their order. */
export function sortByName<T extends { name: string }>(rows: readonly T[], descending: boolean, lang: string): T[] {
  let collator = COLLATORS.get(lang);
  if (!collator) COLLATORS.set(lang, (collator = new Intl.Collator(lang, { numeric: true, sensitivity: "accent" })));
  const sign = descending ? -1 : 1;
  return [...rows].sort((a, b) => sign * collator.compare(a.name, b.name));
}

/** The open rows of one section in the order the page shows them (flat; by category the rows of each category in turn). */
export function orderRows<T extends { name: string; unit?: string }>(
  rows: readonly T[],
  sort: ShoppingSort,
  lang: string,
): T[] {
  if (sort === "aisle" || sort === "store") return groupByAisle(rows).flatMap((g) => g.rows);
  return sortByName(rows, sort === "za", lang);
}
