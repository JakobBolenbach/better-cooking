// The plan the shopping list shows while the user checks rows off (#646, Engineer choice to be confirmed by the owner): the list keeps the plan it has worked out
// instead of planning again after every tick, so the stores, prices and the row order stay put in the shop and the list stays quick. The snapshot is the list as the
// plan was made from; it is kept while the open items of the list are only fewer: every item now is one the snapshot had, with the same amounts, and every open line
// is one it knew. Anything else (a row added, edited, unchecked into a new amount, removed in a way that changes an amount) makes a new plan, as do changed notes,
// settings or plan choices (the host compares those). Pure, no Obsidian. Tested in tests/listPlanSnapshot.test.ts.
import type { ListItems } from "./shopPlanItems";

export interface PlanSnapshot {
  list: ListItems;
  /** The open lines as the planner reads them: the text the plan is made from (checked lines and headings do not matter to it). */
  text: string;
  sigs: ReadonlySet<string>;
  lines: ReadonlyMap<string, number>;
}

const count = (lines: readonly string[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l, (m.get(l) ?? 0) + 1);
  return m;
};

export const snapshotOf = (list: ListItems): PlanSnapshot => ({
  list,
  text: list.lines.join("\n"),
  sigs: new Set(list.items.map((i) => JSON.stringify(i))),
  lines: count(list.lines),
});

/** Does the snapshot still describe the list: nothing new, nothing with another amount. */
export function stillValid(snap: PlanSnapshot, now: ListItems): boolean {
  if (!now.items.every((i) => snap.sigs.has(JSON.stringify(i)))) return false;
  for (const [line, n] of count(now.lines)) if ((snap.lines.get(line) ?? 0) < n) return false;
  return true;
}
