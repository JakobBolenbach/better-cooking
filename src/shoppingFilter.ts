// Showing only the lines of one recipe on the shopping list page (#248). View only: the note is not changed. A line
// shared by several recipes belongs to each of them; a line added by hand belongs to none. Pure functions without
// Obsidian, tested in tests/shoppingFilter.test.ts.
import type { ShoppingRow, ShoppingView } from "./shoppingEdit";

/** Whether the recipe is one of the recipes the line is for. */
export const rowIsFor = (row: ShoppingRow, recipe: string): boolean => row.sources.some((s) => s.recipe === recipe);

/** The recipe to filter by, or null: one that is no longer among the recipes of the open lines (removed, all its lines ticked) does not filter. */
export const activeFilter = (view: ShoppingView, recipe: string | null): string | null =>
  recipe !== null && view.recipes.includes(recipe) ? recipe : null;

/** The view with only the open and done lines of `recipe`, sections without such lines left out; the same view without one. */
export function filterView(view: ShoppingView, recipe: string | null): ShoppingView {
  if (recipe === null) return view;
  const groups = view.groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => rowIsFor(r, recipe)) }))
    .filter((g) => g.rows.length > 0);
  const open = groups.reduce((n, g) => n + g.rows.length, 0);
  return { ...view, groups, done: view.done.filter((r) => rowIsFor(r, recipe)), open };
}
