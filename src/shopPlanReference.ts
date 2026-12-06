// The reference prices of the plan page (issue #337, ADR 0012 D9): the items that no chain of the plan prices but a chain-neutral reference does, as lines "≈ x,xx €
// Richtpreis (Aldi Nord)" with their own sum; the items without any price are the ones the page still lists as "Nicht in diesem Plan". Pure, no Obsidian.
// Tested in tests/shopPlanView.test.ts and tests/shopReference.test.ts.

import type { MissingItem, PlanLine, ShopItem } from "./shopPlanTypes";
import { referenceFor, type ReferencePrice, type ReferenceSource } from "./shopReference";
import { cents } from "./money";
import type { ShopSettings } from "./shopPrices";

export interface ReferenceItem<L> {
  /** The chain whose regular price it is ("Aldi Nord"). */
  chain: string;
  line: L;
}

export interface ReferenceView<L> {
  items: ReferenceItem<L>[];
  /** What the reference prices add up to, estimated (part of the shown total as an estimate, never of the plan's own `total`). */
  sum: number;
}

/** The reference price of every missing item that has one and no real price at a candidate chain (by the item's index in the list), else nothing. */
export function referencePrices(
  missing: readonly MissingItem[],
  items: readonly ShopItem[],
  sources: readonly ReferenceSource[],
  s: ShopSettings,
  today: string,
): Map<number, ReferencePrice> {
  const out = new Map<number, ReferencePrice>();
  if (sources.length === 0) return out;
  for (const m of missing) {
    // A real price at a candidate chain outside the plan is a fact and wins over the estimate; the item stays in "not in this plan" with it.
    if (m.store !== undefined && m.price !== undefined) continue;
    // A substitute of a candidate store is what the ranking counts (before any reference price): it is named in "not in this plan", so the page never shows a second estimate.
    if (m.substitute) continue;
    const item = items[m.index];
    const ref = item ? referenceFor(item, sources, s, today) : null;
    if (ref) out.set(m.index, ref);
  }
  return out;
}

/** The sum of the reference lines, in cents. */
export const referenceSum = (lines: readonly PlanLine[]): number => cents(lines.reduce((t, l) => t + l.price, 0));
