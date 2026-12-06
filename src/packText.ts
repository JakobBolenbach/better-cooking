// Retailer size texts as the Amount syntax of the price book (issue #238, ADR 0012): "500-g-Packung" is "500 g", "je 1,5-kg-Netz" is
// "1.5 kg", "6 x 1,5 l" is "9 l", "je 100 g" at a counter is "per 100 g", "10er" is "10". The retailer's unit price ("1 kg = 1,66",
// "2,22 EUR/kg", "kg-Preis 3,98") is a cross-check: a size that does not fit price and unit price by more than 5 % is replaced by the size the
// unit price gives; when that cannot be read either, the row has no size (one pack). What comes out is read by parseAmount
// (src/shopAmount.ts). Pure, no Obsidian, no network. Tested in tests/packText.test.ts.

import { aisleOf } from "./aisles";
import { ingredientKey } from "./ingredientKey";
import { bunchWeight } from "./pieceWeights";
import { parseAmount } from "./shopAmount";
import { isHerb } from "./unitConversion";
import { baseUnit } from "./units";

/** A size read from a retailer text, in the Amount syntax. */
export interface PackRead {
  amount: string;
  /** The text gave a choice and the smaller one was taken ("400/450 g" is "400 g"). */
  guessed?: boolean;
}
/** The result for a row: where the amount came from ("none": the row has no amount and counts as one pack). */
export interface PackAmount {
  amount?: string;
  guessed?: boolean;
  from: "text" | "unitPrice" | "none";
}
/** EUR per kg (weight) or per litre (volume); the retailer may give two values for two sizes ("1 kg = 3,73/3,31"). */
export interface UnitPrice {
  kind: "weight" | "volume";
  values: number[];
}

/** Largest difference between the unit price and the one that price and size give; above it the size is not trusted. */
const TOLERANCE = 0.05;

const NUM = "\\d+(?:[.,]\\d+)*";
/** A price: "1,66", "1.66", "2,–" (two euros). */
const PRICE = "\\d+(?:[.,](?:\\d+|[–-]))?";
const UNITS = "kg|kilogramm|kilo|g|gramm|l|liter|litre|ml|cl|dl";
const UNIT_NAMES: Record<string, string> = { kilogramm: "kg", kilo: "kg", gramm: "g", liter: "l", litre: "l" };
const PIECE = "st(?:ü|ue)ck|stk\\.?|st\\.|pcs?\\.?|pieces?";
const LEAD = "(?:je|pro|per|/)";

/** "5 x 1,5 l", "500-g-Packung", "400/450 g": count, first number, optional second (a choice), unit. */
const QUANTITY = new RegExp(
  `(?<![\\p{L}\\d.,])(?:(\\d+)\\s*[x×]\\s*)?(${NUM})(?:\\s*[/–-]\\s*(${NUM}))?\\s*-?\\s*(${UNITS})(?![\\p{L}])`,
  "iu",
);
/** "10er", "10 Stück", "6 St.": a pack of pieces. */
const PIECES = new RegExp(`(?<![\\p{L}\\d.,])(\\d+)\\s*-?\\s*(?:er(?![\\p{L}])|(?:${PIECE})(?![\\p{L}]))`, "iu");
const PER_PIECE = new RegExp(`(?:^|[\\s,(])(?:${LEAD}\\s+)?(?:${PIECE})\\s*[),]?(?:\\s|$)`, "iu");
/** The whole size field names one bunch or pot ("Je Bund", "Bund", "1 Bd.", "je Topf"): a pack of one in the unit of its own (see shopNeed), but only for a herb (readPackText). */
const BUNCH_FIELD = new RegExp(`^(?:${LEAD}\\s+)?1?\\s*(bund|bd\\.?|topf)$`, "iu");
/** The whole size field says "per kg", "je 100 g": goods sold by weight, not a pack. "je 1 kg" is a pack (chains write "je" before packs). */
const LOOSE = new RegExp(`^(?:${LEAD}\\s*(1000|100|1)?\\s*(kg|kilo|g|l|liter|ml)|(kg|kilo|l|liter))\\.?$`, "iu");
/** The drained weight is no pack size ("je 670 g, Abtr.-Gew. 360 g"). */
const DRAINED = /abtr\.?\s*-?\s*gew\.?\s*\d[\d.,]*\s*g/giu;

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const unitName = (u: string): string => UNIT_NAMES[u.toLowerCase()] ?? u.toLowerCase();

/** A text as Amount, only when parseAmount reads it back; null otherwise. */
function checked(text: string): string | null {
  return parseAmount(text) ? text : null;
}

function looseText(t: string): string | null {
  const m = LOOSE.exec(t);
  if (!m) return null;
  const unit = unitName(m[2] ?? m[3]);
  const n = m[1] ? Number(m[1]) : undefined;
  if (unit === "kg" || unit === "l") return n === undefined ? `per ${unit}` : null;
  return n === 100 ? `per 100 ${unit}` : null;
}

/** The size of a weight or volume quantity, with its first index. */
function measureRead(t: string): (PackRead & { at: number }) | null {
  const m = QUANTITY.exec(t);
  if (!m) return null;
  const unit = unitName(m[4]);
  const first = readNum(m[2], unit);
  const second = m[3] ? readNum(m[3], unit) : undefined;
  if (first === undefined) return null;
  const choice = second !== undefined && second !== first;
  const size = choice ? Math.min(first, second) : first;
  const total = round3(size * (m[1] ? Number(m[1]) : 1));
  const amount = checked(`${total} ${unit}`);
  return amount ? { amount, ...(choice ? { guessed: true } : {}), at: m.index } : null;
}

function readNum(s: string, unit: string): number | undefined {
  const parsed = parseAmount(`${s} ${unit}`);
  return parsed?.size;
}

/** The size of a pack of pieces ("10er", "10 Stück"), with its first index. */
function piecesRead(t: string): (PackRead & { at: number }) | null {
  const m = PIECES.exec(t);
  const amount = m && Number(m[1]) > 0 ? checked(String(Number(m[1]))) : null;
  return m && amount ? { amount, at: m.index } : null;
}

/** Words of a pack ("1-kg-Netz", "Beutel") and multipacks ("2 x 500 g"): such a 1 kg is a pack, not loose goods. */
const PACKAGED = /netz|beutel|packung|pack(?![\p{L}])|schale|sack|kiste|karton|tüte|\d\s*[x×]\s*\d/iu;

/** Does a retailer text name a pack ("Netz", "Beutel", "Schale", "2 x 500 g")? Also used for a product title. */
export const namesPack = (text: string): boolean => PACKAGED.test(text);

/**
 * The size in a retailer text as Amount, or null when there is none. The first size in the text wins: "je 400/450 g Becher" is "400 g"
 * (guessed), "je 670 g, Abtr.-Gew. 360 g" is "670 g". Only the whole field "je 100 g", "per kg", "je l" means goods by weight; "je 350 g" is a pack.
 * With `item` (the product name), a size of exactly 1 kg for produce is a price per kg (loose goods: "Bananen, 1 kg 1,99"), as bananas are
 * sold by the kilo; other aisles and texts naming a pack ("1-kg-Netz", "2 x 500 g") keep it as a pack. The whole field "Je Bund" is "1 Bund" only
 * for a herb with a bunch weight and "Je Topf" only for a herb; for any other item (or without `item`) it has no amount, as before.
 */
export function readPackText(text: string | undefined, item?: string): PackRead | null {
  const t = (text ?? "").replace(DRAINED, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const loose = looseText(t);
  if (loose) return { amount: loose };
  const whole = BUNCH_FIELD.exec(t)?.[1].toLowerCase();
  if (whole && item !== undefined) {
    const key = ingredientKey(item);
    // Only a herb: "Je Bund" of Radieschen or Lauchzwiebeln stays an empty amount, priced for what the list needs (ADR 0012).
    if (whole === "topf" ? isHerb(key) : bunchWeight(key) !== undefined)
      return { amount: whole === "topf" ? "1 Topf" : "1 Bund" };
  }
  const found = [measureRead(t), piecesRead(t)].filter((r): r is PackRead & { at: number } => r !== null);
  if (found.length > 0) {
    const best = found.sort((a, b) => a.at - b.at)[0];
    if (
      item !== undefined &&
      !best.guessed &&
      /^(1 kg|1000 g)$/.test(best.amount) &&
      !PACKAGED.test(t) &&
      aisleOf(item) === "produce"
    )
      return { amount: "per kg" };
    return { amount: best.amount, ...(best.guessed ? { guessed: true } : {}) };
  }
  return PER_PIECE.test(t) ? { amount: "per piece" } : null;
}

/** A price as a number ("2,–" is 2). */
const priceNum = (s: string): number => Number(s.replace(/[.,][–-]$/, "").replace(",", "."));

/** EUR per kg or l from a price for `qty` of `unit` (g, kg, ml, l). */
function perBase(price: number, qty: number, unit: string): UnitPrice | null {
  const [base, factor] = baseUnit(unit);
  if (!(qty > 0) || !(price > 0) || !Number.isFinite(price) || (base !== "g" && base !== "ml")) return null;
  return { kind: base === "g" ? "weight" : "volume", values: [(price * 1000) / (qty * factor)] };
}

const PER_QTY = new RegExp(`(${NUM})\\s*(kg|g|l|ml)\\s*=\\s*(${PRICE}(?:\\s*/\\s*${PRICE})*)`, "iu");
const SLASH_UNIT = new RegExp(
  `(?<![\\d.,/])(${PRICE})\\s*(€|eur(?:o)?)?\\s*/\\s*(${NUM})?\\s*(kg|g|l|ml)(?![\\p{L}])`,
  "giu",
);
const LABELLED = new RegExp(`(?<![\\p{L}])(kg|l)\\s*-\\s*preis\\s*:?\\s*(${PRICE})`, "iu");

/** The unit price in a retailer text ("1 kg = 1.66", "(2,22 EUR/kg)", "3,78 EUR/1 kg", "kg-Preis 3,98", "1kg=3.73/3.31"); null when there is none. */
export function readUnitPrice(text: string | undefined): UnitPrice | null {
  const t = (text ?? "").replace(/\s+/g, " ");
  const per = PER_QTY.exec(t);
  if (per) {
    const parts = per[3]
      .split("/")
      .map((p) => perBase(priceNum(p.trim()), Number(per[1].replace(",", ".")), per[2].toLowerCase()));
    return parts.every((p) => p)
      ? { kind: (parts[0] as UnitPrice).kind, values: parts.map((p) => (p as UnitPrice).values[0]) }
      : null;
  }
  // A whole number without currency is no price: "400/450 g" is a choice of sizes.
  for (const slash of t.matchAll(SLASH_UNIT))
    if (slash[2] || /[.,]/.test(slash[1]))
      return perBase(priceNum(slash[1]), slash[3] ? Number(slash[3].replace(",", ".")) : 1, slash[4].toLowerCase());
  const labelled = LABELLED.exec(t);
  return labelled ? perBase(priceNum(labelled[2]), 1, labelled[1].toLowerCase()) : null;
}

/** Size to the nearest 5 g (10 g from a kilo): price and unit price are rounded to cents, packs are round numbers. */
function roundedSize(qty: number): number {
  const step = qty < 50 ? 1 : qty < 1000 ? 5 : 10;
  return Math.round(qty / step) * step;
}

/** Weight or volume content in kg or l of a readable pack; null for pieces, goods by weight and what cannot be read. */
function contentOf(amount: string): { kind: UnitPrice["kind"]; units: number } | null {
  const pack = parseAmount(amount);
  if (!pack || pack.loose) return null;
  const [base, factor] = baseUnit(pack.unit);
  return base === "g" || base === "ml"
    ? { kind: base === "g" ? "weight" : "volume", units: (pack.size * factor) / 1000 }
    : null;
}

/**
 * The Amount of a row from the retailer's size text, cross-checked against the price and the unit price text. The size stays when it
 * fits within 5 % (or one cannot compare: pieces, goods by weight, weight against volume). It is replaced by the size the unit price gives
 * when it does not fit, or when the text has none; with no unit price either the row has no amount.
 */
export function packAmount(
  sizeText: string | undefined,
  check: { price?: number; unitPrice?: string; item?: string } = {},
): PackAmount {
  const read = readPackText(sizeText, check.item);
  const up = readUnitPrice(check.unitPrice);
  const price = check.price !== undefined && Number.isFinite(check.price) && check.price > 0 ? check.price : undefined;
  const text: PackAmount | null = read
    ? { amount: read.amount, ...(read.guessed ? { guessed: true } : {}), from: "text" }
    : null;
  if (!up || price === undefined) return text ?? { from: "none" };
  const content = read ? contentOf(read.amount) : null;
  if (text && (!content || content.kind !== up.kind)) return text;
  if (text && content && up.values.some((v) => Math.abs(price / content.units - v) <= v * TOLERANCE)) return text;
  const size = roundedSize((price / up.values[0]) * 1000);
  const amount = size >= 1 ? checked(`${size} ${up.kind === "weight" ? "g" : "ml"}`) : null;
  return amount ? { amount, guessed: true, from: "unitPrice" } : { from: "none" };
}
