// Rows of one shopping-list ingredient bundled into the planner's items (#238, ADR 0012). Split from src/shopPlanItems.ts.
// Pure, no Obsidian. Tested in tests/shopPlanItems.test.ts.

import { estimatedGrams } from "./pieceWeights";
import { countUnit } from "./shopAmount";
import type { ShopItem } from "./shopPlanTypes";
import { baseUnit } from "./units";
import { convertUnit, gramsToMl, mlToGrams } from "./unitConversion";

type Kind = "weight" | "volume" | "count" | "other" | "none";
const KINDS: Record<string, Kind> = { g: "weight", ml: "volume", "": "count" };

/** What an amount counts: weight and volume (in g and ml), things, another unit (spoons), or no amount. */
export function amountKind(amount: number | undefined, unit: string | undefined): Kind {
  return amount === undefined ? "none" : (KINDS[baseUnit(countUnit(unit))[0]] ?? "other");
}

/** A row with what it counts after conversion: spoons and the like are grams or millilitres (`estimated`), a sprig has no amount. */
interface Converted {
  row: ShopItem;
  kind: Kind;
  amount?: number;
  unit?: string;
  /** Native grams and millilitres are not estimates; everything converted is. */
  estimated: boolean;
}

function convertRow(r: ShopItem): Converted {
  const kind = amountKind(r.amount, r.unit);
  if (kind === "weight" || kind === "volume") {
    const [base, factor] = baseUnit(r.unit);
    return { row: r, kind, amount: (r.amount ?? 0) * factor, unit: base, estimated: false };
  }
  if (kind !== "other") return { row: r, kind, amount: r.amount, unit: r.unit, estimated: false };
  const c = convertUnit(r.unit);
  if (c && "pack" in c && c.pack === "one") return { row: r, kind: "none", estimated: false };
  if (!c || "pack" in c) return { row: r, kind, amount: r.amount, unit: r.unit, estimated: false };
  const amount = (r.amount ?? 0) * c.factor;
  return { row: r, kind: c.unit === "g" ? "weight" : "volume", amount, unit: c.unit, estimated: true };
}

/** The unit all weights and volumes of one need are added in: grams when the list gives grams, else millilitres, else what was converted. */
function targetUnit(rows: Converted[]): "g" | "ml" {
  const native = (kind: Kind) => rows.some((c) => c.kind === kind && !c.estimated);
  if (native("weight")) return "g";
  if (native("volume")) return "ml";
  return rows.some((c) => c.kind === "weight") ? "g" : "ml";
}

/** The amount of a weight or volume row in the target unit; a row of the other kind goes through the density of the ingredient. */
function inTarget(c: Converted, target: "g" | "ml", key: string): Converted {
  if (c.unit === target || c.amount === undefined) return c;
  const amount = target === "g" ? mlToGrams(key, c.amount) : gramsToMl(key, c.amount);
  return { ...c, kind: target === "g" ? "weight" : "volume", amount, unit: target, estimated: true };
}

/** Converted amounts are kitchen figures: two decimals are plenty and keep float noise out of the plan. */
const round2 = (n: number): number => Math.round(n * 100) / 100;
const rounded = (it: ShopItem): ShopItem =>
  it.convertedPart === undefined || it.amount === undefined
    ? it
    : { ...it, amount: round2(it.amount), convertedPart: round2(it.convertedPart) };

const withoutAmount = ({ amount: _a, unit: _u, ...rest }: ShopItem): ShopItem => rest;

/**
 * The rows of one ingredient as items. Every row with an amount counts: spoons, cups, pinches and imperial units become grams or
 * millilitres as estimates (src/unitConversion.ts), weight and volume add up in one unit (a row of the other kind goes through the
 * density), amounts in pieces add up as pieces. A unit that cannot be converted (Päckchen, Würfel, stick, Bund, Blatt) stays an item
 * of its own, as a need of its own kind, and is never dropped. Only a row without amount, and a sprig or a handful ("at least one
 * pack"), give way to any row with an amount, because that takes at least one pack anyway. Pieces with a piece weight join the
 * weight item (see mergePieces).
 */
export function bundle(rows: ShopItem[]): ShopItem[] {
  const all = rows.map(convertRow);
  // A row without amount gives way to a row with an amount, but only within its own group: loose and tinned "Tomaten" are two needs.
  const hasAmount = (packOnly: boolean) => all.some((c) => !!c.row.packOnly === packOnly && c.kind !== "none");
  const pool = all.filter((c) => c.kind !== "none" || !hasAmount(!!c.row.packOnly));
  // Tinned and fresh "Tomaten" are two needs of one key: goods from a container never join loose goods.
  const targets = new Map<boolean, "g" | "ml">(
    [false, true].map((packOnly) => [packOnly, targetUnit(pool.filter((c) => !!c.row.packOnly === packOnly))]),
  );
  const out = new Map<string, ShopItem>();
  for (const c0 of pool) {
    const packOnly = !!c0.row.packOnly;
    const c =
      c0.kind === "weight" || c0.kind === "volume" ? inTarget(c0, targets.get(packOnly) ?? "g", c0.row.key) : c0;
    const k = `${c.kind === "other" ? `other:${baseUnit(c.unit)[0]}` : c.kind}${packOnly ? "!" : ""}`;
    const cur = out.get(k);
    if (cur) {
      if (c.amount === undefined) continue;
      cur.amount = (cur.amount ?? 0) + c.amount;
      if (c.estimated) cur.convertedPart = (cur.convertedPart ?? 0) + c.amount;
      continue;
    }
    const item = c.kind === "none" ? withoutAmount(c.row) : c.row;
    out.set(k, {
      ...item,
      ...(c.amount !== undefined ? { amount: c.amount, ...(c.unit ? { unit: c.unit } : {}) } : {}),
      ...(c.estimated && c.amount !== undefined ? { convertedPart: c.amount } : {}),
    });
  }
  mergePieces(out);
  markSupplements(out);
  return [...out.values()].map(rounded);
}

/** How firmly a need stands for itself: goods in g, ml or pieces (0), an unconvertible unit such as Päckchen or Würfel (1), an estimate from spoons and the like (2). */
function firmness(it: ShopItem): number {
  if (amountKind(it.amount, it.unit) === "other") return 1;
  return it.convertedPart !== undefined && it.convertedPart >= (it.amount ?? 0) - 1e-9 ? 2 : 0;
}

/**
 * Of the needs of one ingredient (loose or from a container), the ones less firm than the firmest are supplements: "1 TL Backpulver"
 * next to "2 Päckchen Backpulver", "10 g Hefe" next to "1 Würfel Hefe". The plan does not price them on their own: the pack bought for
 * the firm need covers them, and the line says so. Equally firm needs (300 g and 2 pieces of eggs) all stay.
 */
function markSupplements(out: Map<string, ShopItem>): void {
  for (const packOnly of [false, true]) {
    const group = [...out.entries()].filter(([k]) => k.endsWith("!") === packOnly);
    const firmest = Math.min(...group.map(([, it]) => firmness(it)));
    for (const [, it] of group) if (group.length > 1 && firmness(it) > firmest) it.supplement = true;
  }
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
