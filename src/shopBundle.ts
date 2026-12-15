// Rows of one shopping-list ingredient bundled into the planner's items (#238, ADR 0012). Split from src/shopPlanItems.ts.
// Pure, no Obsidian. Tested in tests/shopPlanItems.test.ts.

import { estimatedGrams } from "./pieceWeights";
import { countUnit } from "./shopAmount";
import type { ShopItem } from "./shopPlanTypes";
import { baseUnit } from "./units";
import { ownValue } from "./ownKeys";
import { convertUnit, gramsToMl, isHerb, isSpoonUnit, mlToGrams } from "./unitConversion";

type Kind = "weight" | "volume" | "count" | "other" | "none";
const KINDS: Record<string, Kind> = { g: "weight", ml: "volume", "": "count" };

/** What an amount counts: weight and volume (in g and ml), things, another unit (spoons), or no amount. */
export function amountKind(amount: number | undefined, unit: string | undefined): Kind {
  return amount === undefined ? "none" : (ownValue(KINDS, baseUnit(countUnit(unit))[0]) ?? "other");
}

/** A row with what it counts after conversion: spoons and the like are grams or millilitres (`estimated`), a sprig has no amount. */
interface Converted {
  row: ShopItem;
  kind: Kind;
  amount?: number;
  unit?: string;
  /** Native grams and millilitres are not estimates; everything converted is. */
  estimated: boolean;
  /** Converted from a spoon or a pinch (not from a cup, ounce or the like): see settleHerbs. */
  spoon?: true;
  /** A herb unit without a size (a sprig, a bunch, a pot, a sheet): see settleHerbs. */
  herb?: "one" | "count" | "least";
}

function convertRow(r: ShopItem): Converted {
  const kind = amountKind(r.amount, r.unit);
  if (kind === "weight" || kind === "volume") {
    const [base, factor] = baseUnit(r.unit);
    return { row: r, kind, amount: (r.amount ?? 0) * factor, unit: base, estimated: false };
  }
  if (kind !== "other") return { row: r, kind, amount: r.amount, unit: r.unit, estimated: false };
  const c = convertUnit(r.unit, r.key);
  if (c && "pack" in c) {
    return c.pack === "one"
      ? { row: r, kind: "none", estimated: false, herb: c.pack }
      : { row: r, kind, amount: r.amount, unit: r.unit, estimated: false, herb: c.pack };
  }
  if (!c) return { row: r, kind, amount: r.amount, unit: r.unit, estimated: false };
  const amount = (r.amount ?? 0) * c.factor;
  return {
    row: r,
    kind: c.unit === "g" ? "weight" : "volume",
    amount,
    unit: c.unit,
    estimated: true,
    ...(isSpoonUnit(r.unit) ? { spoon: true as const } : {}),
  };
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

/**
 * The size-less units of one ingredient: bunches and pots ("3 Bund", "1 Topf") are whole packs and always count, added up; they are never
 * displaced by another amount: "3 Bund Petersilie" and "20 g Petersilie" stay two needs (three bunches, and 20 g, which a store selling
 * only bunches serves with one more, unchecked pack), "1 Bund" and "2 Frühlingszwiebeln" are two needs. The sheets ("Blatt") of an
 * ingredient that is no herb (gelatine) are a count of their own in the same way: kept, added up, never displaced. For a herb of the fixed
 * list (isHerb) a sheet, like a sprig or a handful (any ingredient), is only "at least one pack": it gives way to a bunch or pot and to
 * a firm amount (a herb: grams or millilitres as written, and cups, ounces, pounds and fluid ounces converted to them; any other ingredient:
 * any amount, spoons included), and without one it stays one need (sheets as a count, else a sprig). Only the spoons and pinches (EL, TL,
 * Prise) of a herb are covered by a bunch, pot, sheet or sprig that is bought anyway; for any other ingredient they add up as usual.
 */
function settleHerbs(all: Converted[]): Converted[] {
  const out = new Map<Converted, Converted>();
  for (const packOnly of [false, true]) {
    const group = all.filter((c) => !!c.row.packOnly === packOnly);
    const herbs = group.filter((c) => c.herb);
    const rest = group.filter((c) => !c.herb);
    const counts = herbs.filter((c) => c.herb === "count");
    // The sheets of an ingredient that is no herb (gelatine) are a count like bunches: kept and added up, never displaced.
    const herbKey = isHerb(group[0]?.row.key ?? "");
    const sheets = herbKey ? [] : herbs.filter((c) => c.herb === "least");
    const weak = herbs.filter((c) => c.herb !== "count" && !sheets.includes(c));
    // Only a spoon or a pinch is a small amount; a converted cup, ounce, pound or fluid ounce is a firm amount of the herb.
    const firm = rest.some((c) => c.amount !== undefined && !c.spoon);
    const spoons = herbKey;
    const weakGone = counts.length > 0 || (spoons ? firm : rest.some((c) => c.amount !== undefined));
    const keep = weakGone
      ? []
      : weak.filter((c) => c.herb === "least").length
        ? weak.filter((c) => c.herb === "least")
        : weak;
    const bought = counts.length > 0 || keep.length > 0;
    for (const c of rest) if (!(spoons && !firm && bought && c.spoon)) out.set(c, c);
    const sum = (list: Converted[]) => ({
      ...list[0],
      row: { ...list[0].row, from: list.flatMap((c) => c.row.from ?? []) },
      amount: list.reduce((n, c) => n + (c.amount ?? 0), 0),
    });
    // Bunches and pots are two counts of their own: "1 Topf" and "2 Bund" are not "3 Töpfe".
    const units = new Set(counts.map((c) => baseUnit(c.unit)[0]));
    for (const u of units) {
      const same = counts.filter((c) => baseUnit(c.unit)[0] === u);
      out.set(same[0], sum(same));
    }
    if (sheets.length) out.set(sheets[0], sum(sheets));
    if (keep.length) out.set(keep[0], keep[0].herb === "least" ? sum(keep) : keep[0]);
  }
  return all.filter((c) => out.has(c)).map((c) => out.get(c) as Converted);
}

const withoutAmount = ({ amount: _a, unit: _u, ...rest }: ShopItem): ShopItem => rest;

/**
 * The rows of one ingredient as items. Every row with an amount counts: spoons, cups, pinches and imperial units become grams or
 * millilitres as estimates (src/unitConversion.ts), weight and volume add up in one unit (a row of the other kind goes through the
 * density), amounts in pieces add up as pieces. Pieces and packs with a typical size for the ingredient (Würfel Hefe, stick butter, Becher Sahne) are converted
 * too. A unit with no size for the ingredient (Bund, Topf, Blatt, Päckchen Puddingpulver) stays an item of its own, as a need of its own
 * kind. Bunches and pots (and the sheets of an ingredient that is no herb) add up and are never displaced; a sprig or a handful, and the
 * sheet of a herb ("at least one pack"), give way to a bunch or pot and to an amount, and the spoons of a herb are covered by a bunch, pot,
 * sheet or sprig (see settleHerbs for the exact rules). A row without
 * amount gives way to any row with an amount. Pieces with a piece weight join the
 * weight item (see mergePieces).
 */
export function bundle(rows: ShopItem[]): ShopItem[] {
  const all = settleHerbs(rows.map(convertRow));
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
    const k = `${c.kind === "other" ? `other:${baseUnit(c.unit)[0]}` : c.kind}${packOnly ? "!" : ""}${c.row.packet ? "~" : ""}`;
    const cur = out.get(k);
    if (cur) {
      if (c.amount === undefined) {
        cur.from = [...(cur.from ?? []), ...(c.row.from ?? [])];
        continue;
      }
      cur.amount = (cur.amount ?? 0) + c.amount;
      cur.from = [...(cur.from ?? []), ...(c.row.from ?? [])];
      if (c.estimated) cur.convertedPart = (cur.convertedPart ?? 0) + c.amount;
      continue;
    }
    const item = c.kind === "none" ? withoutAmount(c.row) : c.row;
    out.set(k, {
      ...item,
      ...(c.row.from ? { from: [...c.row.from] } : {}),
      ...(c.amount !== undefined ? { amount: c.amount, ...(c.unit ? { unit: c.unit } : {}) } : {}),
      ...(c.estimated && c.amount !== undefined ? { convertedPart: c.amount } : {}),
    });
  }
  adopt(rows, out);
  mergePieces(out);
  return [...out.values()].map(rounded);
}

/** A row that gave way (no amount next to one with an amount, a herb sprig next to grams) is part of the item that took its place: the first one of its own group (tinned or loose). */
function adopt(rows: ShopItem[], out: Map<string, ShopItem>): void {
  const items = [...out.values()];
  const covered = new Set(items.flatMap((i) => i.from ?? []));
  for (const r of rows)
    for (const n of r.from ?? []) {
      if (covered.has(n)) continue;
      const home = items.find((i) => !!i.packOnly === !!r.packOnly) ?? items[0];
      if (home) home.from = [...(home.from ?? []), n];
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
  weight.from = [...(weight.from ?? []), ...(count.from ?? [])];
  weight.amount = (weight.amount ?? 0) + grams;
  weight.estimatedPart = (weight.estimatedPart ?? 0) + grams;
  weight.estimatedPieces = (weight.estimatedPieces ?? 0) + (count.amount ?? 0);
  out.delete("count");
}
