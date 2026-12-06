// The price of one price-book row for what a shopping item needs (issue #238, ADR 0012): whole packs of a pack row, the proportional
// price of loose goods, and the estimates through typical piece weights. Split from src/shopPrices.ts. Pure, no Obsidian.
// Tested in tests/shopPrices.test.ts and tests/pieceWeights.test.ts.

import { cents } from "./money";
import { baseUnit } from "./units";
import { namesPack, readPackText } from "./packText";
import { amountKind } from "./shopBundle";
import { bunchWeight, estimatedGrams, pieceWeight } from "./pieceWeights";
import { convertUnit, gramsToMl, isBunchUnit, isHerb, mlToGrams } from "./unitConversion";
import { packCapacity, packsNeeded, parseAmount, priceForAmount, type Need, type PackPrice } from "./shopAmount";
import type { PriceRow, PriceWish } from "./shopPrices";

/**
 * The Amount column of a row as a pack of the item. A pack written in a piece unit of the ingredient ("3 Würfel", "4 Päckchen" of baking
 * powder) is read in grams or millilitres, because the need is added up in those (src/unitConversion.ts). That size comes from the table,
 * not from the row, so a price made from it is marked as estimated (`table`).
 */
function readPack(text: string, key: string): (NonNullable<ReturnType<typeof parseAmount>> & { table?: true }) | null {
  const pack = parseAmount(text);
  const c = pack && !pack.loose ? convertUnit(pack.unit, key) : null;
  return pack && c && "factor" in c ? { size: pack.size * c.factor, unit: c.unit, table: true } : pack;
}

/**
 * A row "je Stück" whose product names its size ("Rispentomaten 500 g", also "Rispentomaten 1 kg", "Limetten 5 Stück") is a pack of that
 * size, not one piece. A need in grams or millilitres is priced by it, never as a count of pieces (500 g of tomatoes against that tray
 * are one tray, not seven pieces; 150 g of limes against a net of 5 are one net; 400 ml of cream against "Schlagsahne 200 ml" are two
 * packs). A title with "ca." is an approximation, so that price is marked as estimated. A need in pieces ("6 Tomaten") reads a titled
 * count as it is. A titled weight is the pack or the piece by the one decision of `isPack`, which looks at the title and the piece weight; an item without
 * a piece weight keeps the row per piece. Millilitres of a titled volume are no piece weight, so a need in pieces never reads them.
 * The title always names a pack, never loose goods, so it is read without the item (the 1-kg rule of readPackText is for the Amount
 * field). The row comes back with that size as its Amount, so the price, the packs and the plan line all read the same pack
 * ("2 × 500 g"); any other row comes back unchanged. The result is kept per row and need, so repeated calls cost one lookup.
 */
export function withTitledPack(row: PriceRow, item: PriceWish): PriceRow {
  const text = row.amount?.trim();
  const measured = item.unit === "g" || item.unit === "ml";
  if (!text || !(measured || item.unit === undefined) || !row.product) return row;
  const id = `${item.key}|${item.unit ?? ""}`;
  let seen = TITLED.get(row);
  const hit = seen?.get(id);
  if (hit) return hit;
  const out = readTitledPack(row, item, text, measured);
  if (!seen) TITLED.set(row, (seen = new Map<string, PriceRow>()));
  seen.set(id, out);
  return out;
}

/** The titled packs per row and need (withTitledPack); an already sized row comes back as it is. */
const TITLED = new WeakMap<PriceRow, Map<string, PriceRow>>();
/** The rows whose title only gives its weight about ("ca. 350 g"): the price made from them is an estimate (priceNeed). */
const APPROXIMATE = new WeakSet<PriceRow>();
const ABOUT = /(?:^|[^\p{L}])(?:ca\.?|circa|etwa|ungefähr)(?![\p{L}])|~/iu;

/** "Schale" as the peel of a citrus fruit ("Schale unbehandelt", "Schale zum Verzehr nicht geeignet") is no tray. */
const PEEL =
  /schale\s+(?:unbehandelt|ungewachst|gewachst|zum|nicht|essbar)|(?:unbehandelte|ungewachste|essbare)\s+schale/iu;
/** A count of two or more in the title ("2er", "4 Stück"): the title names a multipack. */
const TITLE_COUNT = /(?:^|[^\p{L}\d])(?:[2-9]|[1-9]\d+)\s*(?:er|stück|stk\.?)(?![\p{L}])/iu;

/** Does the product title itself name a pack: a pack word (not the peel), a multipack ("2 x 500 g") or a count ("4er", "6 Stück")? */
function titleNamesPack(title: string): boolean {
  const t = title.replace(PEEL, " ");
  return namesPack(t) || TITLE_COUNT.test(t);
}

/**
 * Can a titled weight (`grams`) be one piece of `each` grams, or is it a pack? It is decided from the title and the piece weight alone,
 * never from the count, so one row reads the same for every need and the price never falls as the count grows. A word or a count for a
 * pack in the title ("Schale", "Netz", "2 x 500 g", "4er") settles it at once. Otherwise the weight counts only with a margin on both
 * sides: from twice the piece weight a title is a pack; below that it stays one piece, the old reading. The table is rounded up, so a
 * heavy single piece ("Lauch ca. 300 g", "Mango ca. 550 g") lies between 1 and 2 times its table weight and must not read as a pack,
 * and a light pack of two lies there, too, and is priced per piece (a little too high, never too low).
 */
function isPack(grams: number, each: number, title: string): boolean {
  return titleNamesPack(title) || grams / each >= PACK_RATIO;
}
/** A titled weight without a pack word is a pack from this many piece weights on. */
const PACK_RATIO = 2;

function readTitledPack(row: PriceRow, item: PriceWish, text: string, measured: boolean): PriceRow {
  if (!parseAmount(text)?.perPiece) return row;
  const read = readPackText(row.product ?? "");
  const titled = read ? parseAmount(read.amount) : null;
  if (!read || !titled || titled.loose) return row;
  const each = pieceWeight(item.key);
  const [base, factor] = baseUnit(titled.unit);
  const fits =
    !titled.unit ||
    measured ||
    (base === "g" && each !== undefined && isPack(titled.size * factor, each, row.product ?? ""));
  if (!fits) return row;
  const out = { ...row, amount: read.amount };
  if (measured && ABOUT.test(row.product ?? "")) APPROXIMATE.add(out);
  return out;
}

/** Whole packs the item's need takes from a row with a pack amount; undefined otherwise. `need`: the amount the price was made for. */
export function packsForNeed(source: PriceRow, item: PriceWish, need?: Need): number | undefined {
  const text = withTitledPack(source, item).amount?.trim();
  const pack = text ? readPack(text, item.key) : null;
  if (!pack || pack.loose || item.amount === undefined) return undefined;
  return packsNeeded(pack, need ?? { amount: item.amount, unit: item.unit }) ?? undefined;
}

/** A price for what the item needs, the amount it was estimated at and the amount it was made for (only with `estimate`, see priceNeed). */
export interface PricedNeed {
  price: number;
  /** The need (or its estimated part) in grams, or in `estimatedUnit`: the price rests on a conversion. */
  estimated?: number;
  estimatedUnit?: "ml";
  need?: Need;
  /** The pieces priced when a merged need of weight and pieces was priced per piece, or a weight against a pack in pieces. */
  pieces?: number;
  /** Grams of one piece the conversion into `pieces` used (src/pieceWeights.ts): named in the estimate hint so a wrong assumption shows. */
  pieceGrams?: number;
  /** Grams of one bunch the conversion of a weight into the bunches of a row used (src/pieceWeights.ts): named in the estimate hint. */
  bunchGrams?: number;
  /** The bunches that weight makes (rounded up), before they are counted in the packs of the row. */
  bunches?: number;
  /** Whole packs when the need was counted in packs ("3 Bund": three packs of any size). */
  packs?: number;
  /** A number of sheets against a pack that does not say its sheets: one pack is the least, the count of sheets could not be checked. */
  unchecked?: true;
  /** For a pack: how much of the need (in the same frame as `need`) one pack covers; the packs of one store can be combined (src/shopMixedPacks.ts). */
  capacity?: number;
}

/** The price of a need and, for a pack, what share of it one pack holds. */
function priceIn(priced: PackPrice, need: Need): Pick<PricedNeed, "price" | "capacity"> | null {
  const price = priceForAmount(priced, need);
  if (price === null) return null;
  const capacity = priced.loose ? null : packCapacity(priced, need);
  return { price, ...(capacity !== null ? { capacity } : {}) };
}

/**
 * A need of weight and listed pieces ("300 g Zwiebeln" + "2 Zwiebeln") against a price per piece: the weight becomes pieces through the
 * piece weight the merge used (rounded up), so a price per piece still counts.
 */
function inPieces(item: PriceWish, priced: PackPrice): PricedNeed | null {
  const { amount, estimatedPart: part, estimatedPieces: pieces } = item;
  if (item.unit !== "g" || amount === undefined || !part || !pieces) return null;
  const count = pieces + Math.ceil((amount - part) / (part / pieces) - 1e-9);
  const r = priceIn(priced, { amount: count });
  return r === null
    ? null
    : { ...r, estimated: amount, need: { amount: count }, pieces: count, pieceGrams: part / pieces };
}

/** A title that names a bunch ("Petersilie glatt Bund", "1 Bund", "Bündel", "bunch"). */
const BUNCH_TITLE = /(?:^|[^\p{L}])(?:\d+\s*)?(?:bund|bd\.?|bündel|bunch)(?![\p{L}])/iu;
/** A title that names something sold per piece that is no bunch: a pot or plant, a dried, frozen or processed herb. */
const NOT_A_BUNCH =
  /(?:^|[^\p{L}])(?:topf|töpfe|pot|potted|pflanze|plant|pesto|paste|gewürz|spice|getrocknet|trocken|dried|gefrostet|tk|tiefgekühlt|frozen|gefriergetrocknet)|kräutertopf|im\s+topf/iu;

/**
 * A need in grams of a herb against a row in bunches ("80 g Petersilie" against "1 Bund"): the weight becomes bunches through the typical
 * bunch weight (rounded up, bunchWeight), so the bunches are counted instead of one unchecked pack. The chains give a bunch mostly as
 * "per piece" without a unit: such a row of one piece counts as one bunch when its title names a bunch and no pot, plant, dried or
 * processed herb. A per-piece row whose title does not say "Bund" stays unchecked: a herb sold per piece is as often a pot (basil). Not for a pot, a herb without a bunch weight, a need in millilitres or from a container.
 */
function weightInBunches(
  item: PriceWish,
  row: PriceRow,
  pack: { unit?: string; size?: number; loose?: boolean },
): PricedNeed | null {
  const each = bunchWeight(item.key);
  if (item.unit !== "g" || item.amount === undefined || item.packOnly || each === undefined) return null;
  if (pack.loose || !pack.size) return null;
  const title = row.product ?? "";
  const perBunch = !pack.unit && pack.size === 1 && BUNCH_TITLE.test(title) && !NOT_A_BUNCH.test(title);
  if (!isBunchUnit(pack.unit) && !perBunch) return null;
  const bunches = Math.max(1, Math.ceil(item.amount / each - 1e-9));
  const packs = Math.ceil(bunches / pack.size - 1e-9);
  return { price: cents(packs * row.price), packs, estimated: item.amount, bunchGrams: each, bunches };
}

/**
 * A need in grams ("200 g Zitronen") against a price per piece or a pack in pieces ("5 Stück"): the weight becomes pieces through the
 * typical piece weight (rounded up: 200 g are 2 lemons), so the pack still counts. "je Stück" is one piece here, as in inPieces and in
 * a need in pieces ("3 Zwiebeln" against "je Stück"): the line names the pieces and their weight, so a wrong assumption shows. Not for
 * a need from a container, nor for an item without a piece weight.
 */
function weightInPieces(item: PriceWish, priced: PackPrice): PricedNeed | null {
  if (item.unit !== "g" || item.amount === undefined || item.packOnly || item.estimatedPart) return null;
  const each = pieceWeight(item.key);
  if (each === undefined) return null;
  const count = Math.max(1, Math.ceil(item.amount / each - 1e-9));
  const r = priceIn(priced, { amount: count });
  return r === null ? null : { ...r, estimated: item.amount, need: { amount: count }, pieces: count, pieceGrams: each };
}

/** A need in grams against a price per millilitre or the other way round ("300 g Milch" against "1 l"): through the density of the item. */
function viaDensity(item: PriceWish, priced: PackPrice): PricedNeed | null {
  const to = item.unit === "g" ? "ml" : item.unit === "ml" ? "g" : undefined;
  if (!to || item.amount === undefined) return null;
  const amount = to === "ml" ? gramsToMl(item.key, item.amount) : mlToGrams(item.key, item.amount);
  const r = priceIn(priced, { amount, unit: to });
  return r === null
    ? null
    : { ...r, estimated: amount, ...(to === "ml" ? { estimatedUnit: "ml" } : {}), need: { amount, unit: to } };
}

/**
 * A need in grams or millilitres against a pack of a herb counted in bunches, pots or pieces ("1 Topf", "je Stück"): the size of the pot is not known, so
 * one pack is the least and the amount is not checked. Only for a herb of the fixed list (isHerb); false for any other pack or ingredient.
 */
function inHerbPack(item: PriceWish, pack: { unit?: string; loose?: boolean }): boolean {
  const kind = amountKind(item.amount, item.unit);
  if ((kind !== "weight" && kind !== "volume") || pack.loose || !isHerb(item.key)) return false;
  // A pot or bunch from the chains' data is mostly "per piece" (no unit): that counts like a row in bunches or pots.
  if (!pack.unit) return true;
  const c = convertUnit(pack.unit, item.key);
  return !!c && "pack" in c;
}

/**
 * A need in bunches, pots or sheets against a pack that does not count in them: "3 Bund" are three packs of any size, a number of sheets
 * is at least one pack (a pack in sheets is priced exactly before, see priceNeed). Both are unchecked, except bunches or pots against a
 * row in bunches or pots or against one whole pack without a unit ("je Stück", "1", "1 Stück": size 1, one bunch or pot of unknown
 * content, ADR 0012 D10). Null for any other unit or for loose goods.
 */
function inPacks(
  item: PriceWish,
  row: PriceRow,
  pack: { unit?: string; size?: number; loose?: boolean },
): PricedNeed | null {
  const c = convertUnit(item.unit, item.key);
  if (pack.loose || !c || !("pack" in c) || item.amount === undefined) return null;
  const packs = c.pack === "count" ? Math.max(1, Math.ceil(item.amount - 1e-9)) : 1;
  // A count of bunches or pots is checkable against a row in bunches or pots, and against one whole pack without a unit ("je Stück", "1": one
  // bunch or pot of unknown content, ADR 0012 D10); not against sprigs or sheets, and a pack of another unit (10 g) has an unknown size.
  const packUnit = convertUnit(pack.unit, item.key);
  const own =
    c.pack === "count" && (pack.unit ? !!packUnit && "pack" in packUnit && packUnit.pack === "count" : pack.size === 1);
  return { price: cents(packs * row.price), packs, ...(own ? {} : { unchecked: true as const }) };
}

/** A need in sheets (of an ingredient that is no herb) against a pack counted in pieces ("6 Stück", not "je Stück"): its pieces are sheets, so "12 Blatt" take two of them. */
function inSheets(item: PriceWish, priced: PackPrice): PricedNeed | null {
  const c = convertUnit(item.unit, item.key);
  // The leaves of a herb are no countable sheets: a pot sold "je Stück" holds them all, so a herb takes the unchecked pack.
  if (
    isHerb(item.key) ||
    !c ||
    !("pack" in c) ||
    c.pack !== "least" ||
    item.amount === undefined ||
    priced.loose ||
    priced.unit ||
    // "je Stück" is one whole pack of unknown content, not a pack of one sheet: it takes the unchecked pack (inPacks).
    priced.perPiece
  )
    return null;
  const r = priceIn(priced, { amount: item.amount });
  return r === null ? null : { ...r, packs: packsNeeded(priced, { amount: item.amount }) ?? undefined };
}

/**
 * EUR for what the item needs from a row, rounded to cents; null: no usable price (unreadable amount, unit mismatch).
 * With `estimate`, a need in pieces against a price by weight ("2 Zwiebeln" against "per kg" or a "2-kg-Netz") is priced through the
 * typical piece weight (src/pieceWeights.ts), and a need in grams against a price by volume (or the other way round) through the
 * density of the item (src/unitConversion.ts); without a weight for the item, or for a need from a container, there is no price.
 * With `unchecked`, only a price that cannot be checked (one pack of unknown size) is made; usablePrices asks for it last.
 */
export function priceNeed(source: PriceRow, item: PriceWish, estimate = false, unchecked = false): PricedNeed | null {
  const row = withTitledPack(source, item);
  if (!Number.isFinite(row.price) || row.price < 0) return null;
  const text = row.amount?.trim();
  // An empty amount: the price is for what the list needs ("3 Bund" at 0.99 stay 0.99), whatever the unit.
  if (!text) return { price: cents(row.price) };
  // A fetched row whose title read as a herb ("Suppengrün mit Petersilie" Je Bund = "1 Bund") for a need that is no herb: the item decides, so
  // the row is what it was before (ADR 0012): no amount, priced for what the list needs. A hand written row (no product) keeps its amount.
  if (row.product && wrongBunch(text, item.key)) return { price: cents(row.price) };
  const pack = readPack(text, item.key);
  if (!pack || (pack.loose && item.packOnly)) return null;
  if (item.amount === undefined) return pack.loose ? null : { price: cents(row.price) };
  const priced: PackPrice = { ...pack, price: row.price };
  // The last pass of a store (see usablePrices): only what cannot be checked, after every checked or estimated price of the store.
  if (unchecked) return uncheckedPrice(item, row, pack);
  const direct = priceIn(priced, { amount: item.amount, unit: item.unit });
  if (direct !== null) {
    const converted =
      (item.estimatedPart || item.convertedPart || pack.table || APPROXIMATE.has(row)) &&
      (item.unit === "g" || item.unit === "ml");
    return {
      ...direct,
      ...(converted ? { estimated: item.amount, ...(item.unit === "ml" ? { estimatedUnit: "ml" as const } : {}) } : {}),
    };
  }
  const sheets = inSheets(item, priced);
  if (sheets) return sheets;
  const packs = inPacks(item, row, pack);
  if (packs && !packs.unchecked) return packs;
  // Only after the checked rows of the store (the first pass of usablePrices): a pack of unknown size never beats an exact row.
  if (!estimate) return null;
  const bunches = weightInBunches(item, row, pack);
  if (bunches) return bunches;
  const dense = viaDensity(item, priced);
  if (dense) return dense;
  const grams = estimatedGrams(item);
  const r = grams === undefined ? null : priceIn(priced, { amount: grams, unit: "g" });
  return r === null || grams === undefined
    ? (inPieces(item, priced) ?? weightInPieces(item, priced))
    : { ...r, estimated: grams, need: { amount: grams, unit: "g" } };
}

/** "1 Bund" or "1 Topf" of a retailer row for a list item that has no bunch weight (Bund) or is no herb (Topf): readPackText read the title, not the item. */
const wrongBunch = (text: string, key: string): boolean =>
  /^1 (Bund|Topf)$/.test(text) && !(text === "1 Topf" ? isHerb(key) : bunchWeight(key) !== undefined);

/** A price that rests on one pack of unknown size (sheets against a pack without pieces, leaves of a herb, bunches against a sized pack, a herb amount against a pot), or null. */
function uncheckedPrice(item: PriceWish, row: PriceRow, pack: { unit?: string; loose?: boolean }): PricedNeed | null {
  const packs = inPacks(item, row, pack);
  if (packs?.unchecked) return packs;
  if (inHerbPack(item, pack)) return { price: cents(row.price), packs: 1, unchecked: true };
  return inOneBunch(item, row, pack);
}

/**
 * A herb need in no unit the table knows ("1 Petersilie", "2 Stück Basilikum", "1 Pck. Schnittlauch", "1 Schale Basilikum") against a row of exactly
 * one bunch or pot (what "Je Bund" and "Je Topf" of a chain are for a herb, readPackText): one pack that cannot be checked, the least (pieces and no unit count that many, "2 Stück Basilikum" are 2 pots). Before
 * readPackText gave these rows an amount, such a row had none and was priced for whatever the list needed (ADR 0012); this keeps that for
 * the herbs only. It also applies to a hand written row "1 Bund" or "1 Topf" of a herb (a need in pieces against it was no price on main). A need in grams or millilitres is handled by weightInBunches and inHerbPack, any other ingredient keeps its unit match.
 */
function inOneBunch(
  item: PriceWish,
  row: PriceRow,
  pack: { unit?: string; size?: number; loose?: boolean },
): PricedNeed | null {
  const own = convertUnit(pack.unit, item.key);
  if (pack.loose || pack.size !== 1 || !own || !("pack" in own) || own.pack !== "count") return null;
  if (item.amount === undefined || !isHerb(item.key)) return null;
  // Pieces (or no unit) are that many bunches or pots; any other unit the table does not know ("1 Schale") is one.
  const packs = item.unit === undefined || item.unit === "Stück" ? Math.max(1, Math.ceil(item.amount)) : 1;
  return { price: cents(row.price * packs), packs, unchecked: true };
}

/** Any price of a row for the need, including one that cannot be checked: whether the row is usable at all. */
export const priceNeedAny = (row: PriceRow, item: PriceWish): PricedNeed | null =>
  priceNeed(row, item, true) ?? priceNeed(row, item, true, true);

/** EUR for what the item needs from a row, rounded to cents (no piece weights); null: no usable price. */
export const priceForNeed = (row: PriceRow, item: PriceWish): number | null => priceNeed(row, item)?.price ?? null;
