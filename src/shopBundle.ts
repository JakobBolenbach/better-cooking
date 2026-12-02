// Rows of one shopping-list ingredient bundled into the planner's items (#238, ADR 0012). Split from src/shopPlanItems.ts.
// Pure, no Obsidian. Tested in tests/shopPlanItems.test.ts.

import { estimatedGrams } from "./pieceWeights";
import { countUnit } from "./shopAmount";
import type { ShopItem } from "./shopPlanTypes";
import { baseUnit } from "./units";

type Kind = "weight" | "volume" | "count" | "other" | "none";
const KINDS: Record<string, Kind> = { g: "weight", ml: "volume", "": "count" };

/** What an amount counts: weight and volume (in g and ml), things, another unit (spoons), or no amount. */
export function amountKind(amount: number | undefined, unit: string | undefined): Kind {
  return amount === undefined ? "none" : (KINDS[baseUnit(countUnit(unit))[0]] ?? "other");
}

/**
 * The rows of one ingredient as items. Amounts of one kind add up (in g, ml or pieces); a row without amount and an amount that cannot
 * be priced (spoons) are dropped when a row with a priceable amount exists; amounts of different kinds stay separate items (pieces with a piece weight join the weight item, see mergePieces).
 */
export function bundle(rows: ShopItem[]): ShopItem[] {
  const out = new Map<string, ShopItem>();
  const add = (kind: string, it: ShopItem, amount?: number, unit?: string) => {
    // Tinned and fresh "Tomaten" are two needs of one key: goods from a container never join loose goods.
    const k = `${kind === "other" ? `other:${unit}` : kind}${it.packOnly ? "!" : ""}`;
    const cur = out.get(k);
    if (cur) {
      if (amount !== undefined) cur.amount = (cur.amount ?? 0) + amount;
    } else out.set(k, { ...it, ...(amount !== undefined ? { amount, ...(unit ? { unit } : {}) } : {}) });
  };
  const measured = rows.filter((r) => ["weight", "volume", "count"].includes(amountKind(r.amount, r.unit)));
  const pool = measured.length ? measured : rows;
  for (const r of pool) {
    const kind = amountKind(r.amount, r.unit);
    if (kind === "weight" || kind === "volume") {
      const [base, factor] = baseUnit(r.unit);
      add(kind, r, (r.amount ?? 0) * factor, base);
    } else if (kind === "count") add(kind, r, r.amount);
    else add(kind, r, r.amount, r.unit);
  }
  mergePieces(out);
  return [...out.values()];
}

/**
 * Pieces of an ingredient that has a typical piece weight join the weight item of the same ingredient ("300 g Zwiebeln" and "2 Zwiebeln"
 * are 500 g, marked as estimated), so the packs of a store are counted once, not once per kind.
 */
function mergePieces(out: Map<string, ShopItem>): void {
  const weight = out.get("weight");
  const count = out.get("count");
  const grams = count ? estimatedGrams(count) : undefined;
  // A can ("1 Dose Tomaten (400 g)") is no weight of the fresh item: its pieces stay a separate item.
  if (!weight || !count || grams === undefined) return;
  weight.amount = (weight.amount ?? 0) + grams;
  weight.estimatedPart = (weight.estimatedPart ?? 0) + grams;
  weight.estimatedPieces = (weight.estimatedPieces ?? 0) + (count.amount ?? 0);
  out.delete("count");
}
