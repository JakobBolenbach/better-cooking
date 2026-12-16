// How one line of the plan is shown (#238, ADR 0012): the planner's line as plain data (`LineView`, `PartView`) and the functions that make it, split from src/shopPlanView.ts. Names
// of items come from the list, never from the planner's keys. Pure, no Obsidian. Tested in tests/shopPlanView.test.ts.

import type { PlanInput } from "./shopPlanItems";
import { choiceId } from "./productChoices";
import { parseAmount } from "./shopAmount";
import type { PlanLine, PlanPart } from "./shopPlan";
import { priceUsable } from "./shopPrices";
import { amountOf } from "./shopPlanMissing";

export interface LineView {
  /** The planner's item this line prices (`PlanLine.item`): how the shopping list finds the line of a row. Unset for a reference line. */
  item?: number;
  /** The list's amount and name, e.g. "250 g red lentils". */
  title: string;
  price: number;
  brand?: string;
  /** For a priced pack: how many and which ("2 x 1 l"). */
  packs?: { count: number; pack: string };
  /** The list's amount, when the title shows the packs instead and the amount differs. */
  need?: string;
  /** The need in pieces was estimated at this weight ("200 g") from typical piece weights, because the store prices by weight (or g as ml through the density). */
  estimated?: string;
  /** The whole need is an estimate from spoons, cups or the like ("83 g"): shown as "you need ≈ 83 g (estimated)", `need` is left out. */
  estimatedNeed?: string;
  /** A mix of packs ("1 x 500 g + 1 x 250 g"), the largest first; each with its own product and choice. The title names them. */
  parts?: PartView[];
  /** A number of sheets ("12 Blatt") against a pack that does not say its sheets: the line is "at least one pack". */
  unchecked?: boolean;
  /** The need is the sum of weight and this many listed pieces (estimated); the need is shown with "≈" and `estimated` is left out. */
  estimatedPieces?: number;
  /** The need was priced per piece after turning weight into pieces: this many pieces, all estimated; the title shows them with "≈". */
  estimatedAll?: number;
  /** Grams of one piece behind `estimatedAll`. */
  pieceGrams?: number;
  /** Grams of one bunch behind a weight priced in bunches. */
  bunchGrams?: number;
  /** The bunches the weight on the list makes (`need` is the weight, never this count). */
  bunches?: number;
  /** The weight on the list that `estimatedAll` pieces were made from ("150 g"): `need` is this weight, never the piece count. */
  needWeight?: string;
  /** The price is the one of a general item in the price book ("Mehl" for "Weizenmehl"). */
  label?: string;
  /** The retailer's product the line priced (a fetched price). */
  product?: string;
  /** The price is a struck-through "statt" price: shown as "earlier price". */
  earlier?: boolean;
  /** The AI rated the product as a poor match: marked "AI". */
  aiNo?: boolean;
  /** A substitute product, shown as an estimate. */
  substitute?: boolean;
  /** Deposit on top of the price (EUR). */
  deposit?: number;
  /** The user's choice costs more than the cheapest usable candidate of the store: `extra` EUR more than this `product`. */
  cheaper?: { product: string; extra: number };
  /** What a click on "Not this product" and "Always this one" writes (src/productChoices.ts); `always`: the user chose it already. */
  choice?: { item: string; store: string; product: string; always: boolean };
  from?: string;
  until?: string;
  offer: boolean;
  appOnly: boolean;
  /** Day the price was seen. */
  seen?: string;
  old: boolean;
  /** A fallback price: the store has a price of its own for the item, but it is not valid today. */
  ownExpired?: boolean;
}
/** One kind of pack of a mixed buy. */
export interface PartView {
  count: number;
  pack: string;
  price: number;
  brand?: string;
  product?: string;
  choice?: LineView["choice"];
  offer: boolean;
  from?: string;
  until?: string;
  earlier?: boolean;
  aiNo?: boolean;
  substitute?: boolean;
  deposit?: number;
  appOnly?: boolean;
  seen?: string;
  old?: boolean;
}

/** The click targets of a line that names a fetched product. */
function choiceFor(l: PlanLine, product: string, store: string, input: PlanInput): NonNullable<LineView["choice"]> {
  const id = choiceId({ item: l.name, store, product });
  const always = input.choices.some((c) => c.choice === "yes" && choiceId(c) === id);
  return { item: l.name, store, product, always };
}

function partView(p: PlanPart, l: PlanLine, store: string, input: PlanInput): PartView {
  return {
    count: p.packs,
    pack: p.pack,
    price: p.price,
    ...(p.brand ? { brand: p.brand } : {}),
    ...(p.product ? { product: p.product, choice: choiceFor(l, p.product, store, input) } : {}),
    offer: p.offer,
    ...(p.from ? { from: p.from } : {}),
    ...(p.until ? { until: p.until } : {}),
    ...(p.earlier ? { earlier: true } : {}),
    ...(p.aiNo ? { aiNo: true } : {}),
    ...(p.substitute ? { substitute: true } : {}),
    ...(p.deposit !== undefined ? { deposit: p.deposit } : {}),
    ...(p.appOnly ? { appOnly: true } : {}),
    ...(p.seen ? { seen: p.seen } : {}),
    ...(p.old ? { old: true } : {}),
  };
}

/** The list's amount of a line whose title shows packs: never the piece count of an estimate from a weight (it names the weight instead). */
function needOf(estimate: Partial<LineView>, packed: boolean, amount: string, pack?: string): { need?: string } {
  if (estimate.estimatedAll !== undefined) return estimate.needWeight ? { need: estimate.needWeight } : {};
  // A weight priced in bunches always names its weight, also for a row per piece (no pack to show): the line says how many bunches to buy.
  if (estimate.bunches !== undefined) return amount ? { need: amount } : {};
  return packed && amount && amount !== pack && !estimate.estimatedNeed ? { need: amount } : {};
}

/** What the line says about an estimated need: pieces, a converted unit, or g against ml (see LineView). */
function estimateOf(l: PlanLine, amount: string): Partial<LineView> {
  if (l.estimatedAll && l.amount !== undefined) {
    const weight = l.pieceGrams !== undefined && l.estimated !== undefined;
    return {
      estimatedAll: l.amount,
      ...(weight ? { pieceGrams: l.pieceGrams, needWeight: amountOf({ amount: l.estimated, unit: "g" }, false) } : {}),
    };
  }
  if (l.estimated === undefined) return {};
  // A weight priced in bunches: the weight on the list is exact, only the bunches are an estimate.
  if (l.bunchGrams !== undefined && l.bunches !== undefined) return { bunches: l.bunches };
  if (l.estimatedPieces) return { estimatedPieces: l.estimatedPieces };
  const text = amountOf({ amount: l.estimated, unit: l.estimatedUnit ?? "g" }, true);
  return text === amount ? { estimatedNeed: text } : { estimated: text };
}

export function lineView(l: PlanLine, store: string, input: PlanInput): LineView {
  // A pack of one piece ("per piece", "1 Stück") is no pack to show: the amount says it.
  const pack = l.pack ? parseAmount(l.pack) : null;
  const packs =
    l.packs !== undefined && l.pack && pack && !(pack.size === 1 && !pack.unit)
      ? { count: l.packs, pack: l.pack }
      : undefined;
  const parts = l.parts?.map((p) => partView(p, l, store, input));
  const merged = l.estimated !== undefined && !!l.estimatedPieces;
  const plain = amountOf(l, !!l.converted);
  const estimate = estimateOf(l, plain);
  // Spoons, cups and the like are estimates themselves: "≈ 30 ml".
  const amount = merged || l.estimatedAll || l.converted || estimate.estimatedNeed ? `≈ ${plain}` : plain;
  const packText = parts
    ? parts.map((p) => `${p.count} × ${p.pack}`).join(" + ")
    : packs
      ? `${packs.count} × ${packs.pack}`
      : "";
  return {
    ...(l.item !== undefined ? { item: l.item } : {}),
    title: packText ? `${packText} ${l.name}` : `${amount ? `${amount} ` : ""}${l.name}`,
    price: l.price,
    ...(l.brand ? { brand: l.brand } : {}),
    ...(packs ? { packs } : {}),
    ...(parts ? { parts } : {}),
    ...needOf(estimate, !!(packs || parts), amount, packs?.pack),
    ...estimate,
    ...(l.bunchGrams !== undefined ? { bunchGrams: l.bunchGrams } : {}),
    ...(l.unchecked ? { unchecked: true } : {}),
    ...(l.label ? { label: l.label } : {}),
    ...(l.product ? { product: l.product, choice: choiceFor(l, l.product, store, input) } : {}),
    ...(l.cheaper && l.cheaper.price < l.price - 0.004
      ? { cheaper: { product: l.cheaper.product, extra: Math.round((l.price - l.cheaper.price) * 100) / 100 } }
      : {}),
    ...(l.earlier ? { earlier: true } : {}),
    ...(l.aiNo ? { aiNo: true } : {}),
    ...(l.substitute ? { substitute: true } : {}),
    ...(l.deposit !== undefined ? { deposit: l.deposit } : {}),
    ...(l.from ? { from: l.from } : {}),
    ...(l.until ? { until: l.until } : {}),
    offer: l.offer,
    appOnly: !!l.appOnly,
    ...(l.seen ? { seen: l.seen } : {}),
    old: l.old,
  };
}

/** A fallback line (a general item's price) in a store whose own price for the item is not valid today. */
export function ownExpired(l: PlanLine, storeId: string, input: PlanInput, today: string): { ownExpired?: true } {
  if (!l.label) return {};
  const own = input.prices.filter((r) => r.item === l.key && r.store === storeId && !r.fallback);
  return own.length > 0 && own.every((r) => !priceUsable(r, today)) ? { ownExpired: true } : {};
}
