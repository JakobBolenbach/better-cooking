// From a price-book price to the price for the amount a shopping list needs (issue #238, ADR 0012).
// The Amount column of the price book is either a pack ("500 g": whole packs, rounded up) or marks loose goods ("per kg", "/kg",
// "per l", "/l", "je kg", "je l": proportional to the amount). No usable price for the unit (spoon, pinch, g against ml, pieces
// against kg) gives null, which means "no price" for that store. Unit conversion is shared with the shopping list (baseUnit in
// src/units.ts), numbers are read like everywhere else (readNumber in src/quantities.ts). Tested in tests/shopAmount.test.ts.

import { cents } from "./money";
import { readNumber } from "./quantities";
import { baseUnit } from "./units";

export interface PackPrice {
  /** EUR for one pack, or for one unit of loose goods. */
  price: number;
  /** Content of one pack in `unit` (500 for a 500 g pack; 1 for "1 piece"); 1 for loose goods. */
  size: number;
  /** Unit of the content; none = pieces. */
  unit?: string;
  /** Loose goods: the price is for `size` `unit` (kg, l), the needed amount is paid proportionally. */
  loose?: boolean;
  /** "je Stück": one whole pack of unknown content, not a pack of one piece. */
  perPiece?: true;
}
export interface Need {
  amount: number;
  unit?: string;
}

const LOOSE = /^(?:per|je|\/)\s*(\d[\d.,]*)?\s*(kg|g|l|ml)$/i;
/** Pieces: "per piece", "je Stück", "/Stück" mean one piece costs the price; "1 Stück", "6 pcs" are packs of pieces. */
const PIECE_WORD = "st(?:ü|ue)ck|stk\\.?|st\\.?|pcs?\\.?|pieces?";
const PER_PIECE = new RegExp(`^(?:per|je|pro|\\/)\\s*(?:${PIECE_WORD})$`, "iu");
const PIECE_UNIT = new RegExp(`^(?:${PIECE_WORD})$`, "iu");
/** The unit of pieces is no unit ("Stück", "pcs"): counts have none. */
export const countUnit = (unit?: string): string | undefined =>
  unit && PIECE_UNIT.test(unit.trim()) ? undefined : unit;
const STALK = /^stangen?$/i;
/** "Stange"/"Stangen" as written in a need or in the Amount column (the same spelling on both sides). */
export const isStalk = (unit?: string): boolean => unit !== undefined && STALK.test(unit.trim());
const PACK = /^(\d[\d.,]*)\s*([\p{L}.]*)$/u;

/** Reads the Amount column: "per kg", "/kg", "je l", "per 100 g" (loose goods), "500 g", "1.000 g", "6" (a pack). Null when it cannot be read or is zero. */
export function parseAmount(text: string): (Pick<PackPrice, "size" | "unit" | "loose"> & { perPiece?: true }) | null {
  const t = text.trim().replace(/\s+/g, " ");
  // "je Stück" in chain data is the form of a whole pack (a pot, a bag) whose content is not said, unlike "6 Stück" (six pieces).
  if (PER_PIECE.test(t)) return { size: 1, unit: undefined, perPiece: true };
  const loose = LOOSE.exec(t);
  const m = loose ?? PACK.exec(t);
  if (!m) return null;
  const unit = m[2] ? m[2].toLowerCase() : undefined;
  const size = m[1] === undefined ? 1 : readNumber(m[1], unit);
  if (size === undefined || !(size > 0)) return null;
  return loose ? { size, unit, loose: true } : { size, unit: countUnit(m[2] || undefined) };
}

/** Needed amount divided by pack content in the same base unit; null when the units do not fit or a number is invalid. */
function contentRatio(pack: Pick<PackPrice, "size" | "unit">, need: Need): number | null {
  // A need in pieces that has a piece weight lost its "Stange" (pieceUnit); a row "1 Stange" is a pack of those pieces then.
  const packUnit = need.unit === undefined && isStalk(pack.unit) ? undefined : pack.unit;
  const [packBase, packFactor] = baseUnit(countUnit(packUnit));
  const [needBase, needFactor] = baseUnit(countUnit(need.unit));
  const content = pack.size * packFactor;
  const wanted = need.amount * needFactor;
  if (
    packBase.toLowerCase() !== needBase.toLowerCase() ||
    !(content > 0) ||
    !(wanted > 0) ||
    !Number.isFinite(content + wanted)
  )
    return null;
  return wanted / content;
}

/** The share of the needed amount that one pack holds (2 for a pack of 500 g against a need of 250 g); null when the units do not fit. */
export function packCapacity(pack: Pick<PackPrice, "size" | "unit">, need: Need): number | null {
  const ratio = contentRatio(pack, need);
  return ratio === null ? null : 1 / ratio;
}

/** Number of whole packs that cover the needed amount (at least 1); null when the units do not fit (g against ml, spoons against g) or a number is invalid. */
export function packsNeeded(pack: Pick<PackPrice, "size" | "unit">, need: Need): number | null {
  const ratio = contentRatio(pack, need);
  return ratio === null ? null : Math.max(1, Math.ceil(ratio - 1e-9));
}

/** Only weight and volume can be loose goods ("per kg", not "per piece"). */
const isMeasure = (unit?: string): boolean => ["g", "ml"].includes(baseUnit(unit)[0]);

/**
 * Price for the needed amount in EUR, rounded to cents. Loose goods: proportional. Otherwise: whole packs times the pack price.
 * Null when the units do not fit or the price is invalid.
 */
export function priceForAmount(pack: PackPrice, need: Need): number | null {
  if (!Number.isFinite(pack.price) || pack.price < 0) return null;
  if (pack.loose) {
    const ratio = isMeasure(pack.unit) ? contentRatio(pack, need) : null;
    return ratio === null ? null : cents(ratio * pack.price);
  }
  const packs = packsNeeded(pack, need);
  return packs === null ? null : cents(packs * pack.price);
}

/** A size in the title ("2 kg", "500 g", "0,75 l") in the Amount syntax; undefined when there is none. */
export function titleAmount(title: string): string | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)(?![\p{L}])/iu.exec(title);
  return m ? `${m[1]} ${m[2]}` : undefined;
}
