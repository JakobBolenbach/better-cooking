// The price book feed of a receipt (ADR 0014 "Price book feed", part 6): which lines of a confirmed receipt become price book rows, which stop of
// the Stores note carries them, and what the receipt does to the rows that are already there. Only a line the user confirmed as regular price, with
// no discount of its own, with a price per amount (a pack size the user kept, or a weighed line's price per kg) is fed; an offer line never is
// (ADR 0014, owner decision B16). Hand rows are never changed: only a row whose link resolves to a marked receipt note is the plugin's
// (the structured Source of part 5). Pure, no Obsidian. The write is src/receiptFeedWrite.ts. Tested in tests/receiptFeed.test.ts.
import { chainIdOf } from "./stops";
import { isUsed, placeOfText } from "./chainUse";
import { keyerOf } from "./chainKeys";
import { cleanStoreName } from "./shopping";
import { parseAmount } from "./shopAmount";
import { baseUnit } from "./units";
import { canBeRegular } from "./receiptEdit";
import { ingredientKey } from "./ingredientKey";
import { oneLine } from "./lineEscape";
import { planStops } from "./stopsPlan";
import type { Receipt, ReceiptLine } from "./receipts/types";

/** One price book row a receipt line asks for: the item as the user wrote it, the price for one pack (or one kg when `loose`), the pack text. */
export interface FeedRow {
  item: string;
  /** Cents for one pack, or for one kg of a weighed line. */
  cents: number;
  /** The pack size the user kept ("1 l", "500 g", "6"); empty for a weighed line (`loose`). */
  pack: string;
  /** A weighed line: the price is per kg, written as loose goods ("per kg"). */
  loose: boolean;
}

const WEIGHED = /^kg$/i;

/** The pack a line's `Pack` cell says, when it is a pack of a known content (not "per kg", not "je Stück" of unknown content). */
function packOf(pack: string): string | undefined {
  const text = pack.trim().replace(/\s+/g, " ");
  const a = text ? parseAmount(text) : null;
  return a && !a.loose && !a.perPiece ? text : undefined;
}

/** The price in cents of one piece of a line that is no weighed line: the unit price of a quantity line, or the line total of a single piece. */
function pieceCents(l: ReceiptLine): number | undefined {
  if (l.unitCents !== undefined) return l.unitCents > 0 ? l.unitCents : undefined;
  return l.totalCents !== undefined && l.totalCents > 0 && (l.qty === undefined || l.qty === 1)
    ? l.totalCents
    : undefined;
}

/**
 * The row of one line, or undefined when the line is not fed: no item key, a kind that is not `regular` (an offer, or not confirmed), a line that
 * cannot be a regular price (`canBeRegular`: no amount above zero, a discount of its own, a deposit), and no pack size to price it against (a weighed line needs none: its price is per kg).
 */
export function feedRowOf(l: ReceiptLine): FeedRow | undefined {
  const item = oneLine(l.item);
  if (!item || !ingredientKey(item) || l.kind !== "regular" || !canBeRegular(l)) return undefined;
  if (l.unit && WEIGHED.test(l.unit) && l.unitCents !== undefined && l.unitCents > 0)
    return { item, cents: l.unitCents, pack: "", loose: true };
  const pack = packOf(l.pack);
  const cents = pack ? pieceCents(l) : undefined;
  return pack && cents !== undefined ? { item, cents, pack, loose: false } : undefined;
}

/** The rows a receipt feeds, in line order. */
export const feedRowsOf = (r: Receipt): FeedRow[] =>
  r.lines.flatMap((l) => {
    const row = feedRowOf(l);
    return row ? [row] : [];
  });

/**
 * The key a row is replaced by: the item key and the amount in the base unit with the loose-goods flag (`1 l` and `1000 ml` are one key; a per-kg
 * price and a pack of `1 kg` are two). Undefined for an amount that cannot be read, which then matches nothing.
 */
export function amountKey(amount: string, item: string): string | undefined {
  const a = parseAmount(amount.trim());
  const key = ingredientKey(item);
  if (!a || !key) return undefined;
  const [base, factor] = baseUnit(a.unit);
  return `${key}|${a.loose ? "loose" : a.perPiece ? "piece" : "pack"}|${base.toLowerCase()}|${a.size * factor}`;
}

/** The chain id a receipt's chain name stands for (a built chain by its names, else the name as a slug); undefined for none. */
export const receiptChainId = (chain: string): string | undefined => chainIdOf(cleanStoreName(chain));

/**
 * The stop whose name goes into the Store cell: the first row of the stops table, in table order, that is in use (`yes`, or `auto` with coordinates inside
 * the radius), has a name, and whose name the planner reads as the receipt's chain (`refOf`, so another stop of the same name that comes first in
 * another chain does not count). Undefined when there is none: nothing is fed, and no stop is created.
 */
export function eligibleStop(storesText: string, chain: string): string | undefined {
  const id = receiptChainId(chain);
  if (!id) return undefined;
  const place = placeOfText(storesText);
  const keyer = keyerOf(storesText);
  for (const { stop, source } of planStops(storesText).stops) {
    const name = cleanStoreName(stop.name);
    if (source === "table" && name && isUsed(stop, place) && keyer.refOf(name)?.id === id) return name;
  }
  return undefined;
}
