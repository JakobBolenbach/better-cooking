// From the fetched-prices notes to the planner's price rows (issue #238, ADR 0012 "Amended 01.12.2026: fetched prices", Matching and
// Amounts and prices): every store's catalog (src/priceCatalog.ts) is matched against the items of the shopping list (src/productMatch.ts),
// the product choices of the user are applied (src/productChoices.ts: a `no` product is dropped, a `yes` product is the only candidate
// while the store has it), and each candidate becomes a `PriceRow` that names its product. One pool: offers and regular prices are rows
// like any other, the planner takes the cheapest usable one.
//
// Rules of this module (the numbers are the ADR's initial values, TOP_PER_STORE and MIN_SCORE live in src/productMatch.ts):
// - Only rows that are usable today are matched (an offer within From..Until, an app price only when the setting allows it), so an expired
//   offer never uses up a place among the candidates.
// - A "statt" price (Kind `earlier`) is a regular row marked `earlier`. It never supersedes anything, and it counts only for a store and item
//   that has no hand-written regular price and no `regular` row among the candidates. A UVP is never in the note.
// - A fetched `regular` row supersedes a hand-written regular price of the same store and list item key when it is newer than the hand
//   row's Seen (the same day: the hand price wins; a hand row without Seen is never superseded). A hand price with a brand is superseded
//   only by a fetched row of that brand. Only a candidate that passed the matching and the choices can supersede, so a product the user
//   rejected never takes a hand price away. It supersedes only for a need it can price as checked or estimated (`priceNeed(…, true)` is not
//   null; a pack of unknown size, `priceNeedAny`, never does), and only a hand row that fits that need; a hand row stays for the other needs of its key. Offers are never superseded.
// - A `yes` (or `ai-yes`) choice applies only to a product that passes the matching for the need, not to any product of the store.
//   An `ai-no` candidate is ranked last and marked (`aiNo`), taken only when no other candidate is usable.
// - A product that fills no score band (#670), in steps: first one the store cannot price for the need, one the user refused (`no`), the AI refused (`ai-no`) and, outside a
//   reference chain, a "statt" price; when that finds nothing only the first two; then none. With `regularOnly` (a reference chain) an offer or a "statt" price never counts.
//   Bands are counted from the best product that is left, so rows that cannot stand for the item never push an earlier price out of the candidates.
//   A second search, which lets a "statt" price fill bands, runs when the first found products but no regular one (also a variant or a substitute), outside a reference chain.
//   The brand setting acts later, in the planner. Tested in tests/keepEarlierPrice.test.ts.
// - A note that cannot be read is treated as missing for the plan (`damaged`), a note of another kind is ignored.
// - A row without a readable amount is a price per pack of one ("1"): it fits an item without amount, never a weight.
// Pure, no Obsidian, no network, no clock (today is passed in). Tested in tests/fetchedRows.test.ts.

import { kindOf } from "./chains/brandKinds";
import { isCatalogText, parseCatalog, type OfferRow, type PriceCatalog, type RegularRow } from "./priceCatalog";
import { buyNames, containerOf } from "./buyName";
import { chooseCandidates, choiceFor, hasChoices, type ProductChoice } from "./productChoices";
import {
  TOP_PER_STORE,
  prepareCatalog,
  prepareItem,
  scoreProduct,
  type CatalogEntry,
  type PreparedItem,
  type MatchProduct,
} from "./productMatch";
import { matchSubstituting } from "./productSubstitute";
import { parseAmount } from "./shopAmount";
import type { ShopItem } from "./shopPlanTypes";
import {
  isOffer,
  isoDay,
  needTag,
  priceNeed,
  priceNeedAny,
  priceUsable,
  sameBrand,
  type PriceRow,
  hasOpenPrice,
} from "./shopPrices";
import { baseUnit } from "./units";
import { ownValue, dict } from "./ownKeys";

/** What the plan knows of a store's prices note: readable, or damaged (it is ignored until the next fetch rewrites it). */
export interface StoreFetch {
  state: "ok" | "damaged";
}

export interface FetchedInput {
  items: ShopItem[];
  stores: { id: string; name: string }[];
  /** The text of the prices note per store id; no entry, or undefined: the store has no note. */
  catalogs: Record<string, string | undefined>;
  choices: readonly ProductChoice[];
  /** The rows of the price book in the Stores note (no general-item copies). */
  hand: readonly PriceRow[];
  today: string;
  /** The plan's setting; an app-only price is left out when false. Default true. */
  includeAppOnly?: boolean;
  /** Only rows of Kind `regular` are candidates (a reference chain: no offer, no "statt" price, ADR 0012 D9). */
  regularOnly?: boolean;
}

export interface FetchedResult {
  rows: PriceRow[];
  /** The hand rows (the very objects of `hand`) that a fetched regular price supersedes for every need of their key. */
  superseded: Set<PriceRow>;
  /** A hand row superseded for some needs of its key only: the copies (tagged with the need) for the needs it still stands for. */
  retagged: Map<PriceRow, PriceRow[]>;
  /** Per store id that has a note the plan reads or knows to be damaged. */
  stores: Record<string, StoreFetch>;
}

/** A product of a catalog: what the matcher reads, and the price rows it gives (an offer with an app price gives two). */
interface Entry extends MatchProduct {
  kind: "offer" | "regular" | "earlier";
  rows: PriceRow[];
  /** What it costs per base unit (per piece without a unit), to order products of the same score cheapest first. */
  cost: number;
}

/** The day a note was fetched ("2026-12-01T18:04" gives "2026-12-01"). */
const fetchDay = (c: PriceCatalog): string | undefined => c.header.fetched?.slice(0, 10);

function unitCost(price: number, amount: string): number {
  const pack = parseAmount(amount);
  if (!pack) return price;
  const [, factor] = baseUnit(pack.unit);
  return price / (pack.size * (pack.unit ? factor : 1));
}

function offerEntry(o: OfferRow, store: string, day: string | undefined): Entry {
  const amount = o.amount || "1";
  const row = (price: number, appOnly: boolean): PriceRow => ({
    item: "",
    store,
    price,
    amount,
    ...(o.brand ? { brand: o.brand } : {}),
    from: o.from,
    until: o.until,
    ...(day ? { seen: day } : {}),
    source: "retailer page",
    product: o.product,
    ...(o.deposit !== undefined ? { deposit: o.deposit } : {}),
    ...(appOnly ? { appOnly: true } : {}),
  });
  const rows: PriceRow[] = [];
  if (hasOpenPrice(o)) rows.push(row(o.price, false));
  if (o.appPrice !== undefined && (!hasOpenPrice(o) || o.appPrice < o.price)) rows.push(row(o.appPrice, true));
  return {
    title: o.product,
    brand: o.brand,
    amount: o.amount || undefined,
    kind: "offer",
    rows,
    cost: Math.min(...rows.map((r) => unitCost(r.price, amount))),
  };
}

function regularEntry(r: RegularRow, store: string, chain: string): Entry {
  const amount = r.amount || "1";
  return {
    title: r.product,
    brand: r.brand,
    amount: r.amount || undefined,
    extra: kindOf(chain, r.brand, r.product),
    kind: r.kind,
    rows: [
      {
        item: "",
        store,
        price: r.price,
        amount,
        ...(r.brand ? { brand: r.brand } : {}),
        seen: r.seen,
        source: "retailer page",
        product: r.product,
        ...(r.kind === "earlier" ? { earlier: true } : {}),
        ...(r.deposit !== undefined ? { deposit: r.deposit } : {}),
      },
    ],
    cost: unitCost(r.price, amount),
  };
}

/** The products of a catalog that can be priced today: offers inside their days, app prices only when allowed. */
function usableEntries(c: PriceCatalog, store: string, today: string, includeAppOnly: boolean): Entry[] {
  const day = fetchDay(c);
  const entries = [
    ...c.offers.map((o) => offerEntry(o, store, day)),
    ...c.regular.map((r) => regularEntry(r, store, c.header.chain)),
  ];
  return entries
    .map((e) => ({ ...e, rows: e.rows.filter((r) => priceUsable(r, today) && (includeAppOnly || !r.appOnly)) }))
    .filter((e) => e.rows.length > 0);
}

/** The state of a note for the plan: readable, damaged (our note, but it breaks an invariant), or nothing the plan reads. */
export function readCatalog(text: string | undefined): { catalog?: PriceCatalog; state?: StoreFetch } {
  if (!text?.trim()) return {};
  const read = parseCatalog(text);
  if (!read.ok) return isCatalogText(text) ? { state: { state: "damaged" } } : {};
  return { catalog: read.catalog, state: { state: "ok" } };
}

/** The hand row is not newer than the fetched price, or its brand is not the one of the fetched row. */
function supersedes(hand: PriceRow, fetched: PriceRow): boolean {
  const seen = isoDay(hand.seen);
  const now = isoDay(fetched.seen);
  if (seen === null || now === null || seen >= now) return false;
  return !hand.brand || (!!fetched.brand && sameBrand(hand.brand, fetched.brand));
}

/**
 * Can the product be priced for what the item needs (a pack that fits, loose goods only for loose need): any of its rows, also one pack of
 * unknown size. That is a usable candidate (a herb pot is the only way to price a herb at that store; the planner ranks it after every checked
 * price), but it supersedes nothing and is no price to compare with (`cheaper`).
 */
const usableFor = (item: ShopItem) => (e: Entry) => e.rows.some((r) => priceNeedAny(r, item) !== null);

/** The cheapest total any of the entries costs for the need (checked or estimated, never a pack of unknown size); undefined when none can be priced. */
function cheapest(item: ShopItem, entries: readonly Entry[]): { product: string; price: number } | undefined {
  let best: { product: string; price: number } | undefined;
  for (const e of entries)
    for (const r of e.rows) {
      const price = priceNeed(r, item, true)?.price;
      if (price !== undefined && (!best || price < best.price)) best = { product: e.title, price };
    }
  return best;
}

/** The hand rows a fetch supersedes, per need tag of the key. */
type Gone = Map<PriceRow, Set<string>>;

/** The products of the store that pass the matching for the need (not cut to the best few): the only ones a `yes` choice may take. */
const passing = (wanted: PreparedItem, ready: readonly CatalogEntry<Entry>[]): Entry[] =>
  ready.filter((c) => scoreProduct(wanted, c.prepared) !== null).map((c) => c.product);

/**
 * The products of the first name that finds any: the buy names of the item (src/buyName.ts), the main one first. The same names as the
 * fetch (`wantedOf`), and the fetch keeps what passes for the light readings too (src/productSubstitute.ts), so what was fetched for an item is what the plan matches it with. Only when no name has a real product does a
 * substitute price the item (src/productSubstitute.ts); `substitute` says so.
 */
function firstMatch(
  item: ShopItem,
  ready: readonly CatalogEntry<Entry>[],
  usable: (e: Entry) => boolean,
  strict: (e: Entry) => boolean,
) {
  const need = { unit: item.unit, compare: (a: Entry, b: Entry) => a.cost - b.cost };
  const hint = item.container ?? containerOf(item.name) ?? item.packet ?? item.unit;
  const names = buyNames(item.name, false);
  if (!names.length) return { wanted: prepareItem(item.name, hint), auto: [], substitute: false };
  return matchSubstituting(
    names.map((n) => prepareItem(n, hint)),
    ready,
    need,
    TOP_PER_STORE,
    usable,
    strict,
  );
}

/** The rows of one item (one need of its key) at one store, and the hand rows they supersede (into `gone`). */
function rowsFor(
  item: ShopItem,
  ready: readonly CatalogEntry<Entry>[],
  store: { id: string; name: string },
  input: FetchedInput,
  gone: Gone,
): PriceRow[] {
  // The container tells the aisle ("2 Dosen Tomaten" is tinned, "500 g Tomaten" is fresh); the unit alone does not.
  // The name itself first; an alternative ("..., ersatzweise normale Walnusskerne") only when the store has nothing for the one before.
  const fits = usableFor(item);
  // A product that fills no score band, in steps (#670): first one the store cannot price for the need, one the user refused (`no` in the Stores note), one
  // the AI refused (`ai-no`) and, outside a reference chain, a "statt" price; then only the first two (the rest may stand in when nothing else is
  // left, as `chooseCandidates` ranks them); then none. For a reference chain an offer or a "statt" price never counts. The brand setting is only
  // known to the planner (`qualifies`), not here.
  const choice = choiceFor(input.choices, item.name, store.name);
  const usable = (e: Entry) => fits(e) && choice(e.title) !== "no" && (!input.regularOnly || e.kind === "regular");
  const strict = (e: Entry) => choice(e.title) !== "ai-no" && e.kind !== "earlier";
  let found = firstMatch(item, ready, usable, strict);
  // A "statt" price is a stopgap that counts only where no regular price is found (see `keep` below), so it may fill a band then (next to an offer, or
  // before a variant or a substitute). Not in a reference chain, and not for an item without any product.
  if (
    !input.regularOnly &&
    found.auto.length > 0 &&
    (found.substitute || !found.auto.some((m) => m.product.kind === "regular"))
  )
    found = firstMatch(item, ready, usable, (e) => choice(e.title) !== "ai-no");
  const { wanted, auto, substitute } = found;
  const {
    picked: chosen,
    passed,
    marked,
  } = chooseCandidates(
    auto.map((m) => m.product),
    hasChoices(input.choices, item.name, store.name) ? passing(wanted, ready) : [],
    input.choices,
    item.name,
    store.name,
    fits,
  );
  const hand = input.hand.filter(
    (r) => r.store === store.id && r.item === item.key && !isOffer(r) && !r.fallback && priceNeedAny(r, item) !== null,
  );
  // Only a regular price that can price this need counts as one (an `ai-no` one that was taken as the last resort supersedes nothing).
  // A substitute is no real price: it never takes a hand price away.
  const regular = substitute ? [] : chosen.filter((e) => e.kind === "regular" && fits(e) && !marked.includes(e));
  // A statt price is a stopgap: only where nothing better says what the item costs here.
  const keep = chosen.filter((e) => e.kind !== "earlier" || (regular.length === 0 && hand.length === 0));
  // What the user's choice costs: the cheapest usable candidate it passed over (a statt price is no real price to compare with).
  const cheaper = cheapest(
    item,
    passed.filter((e) => e.kind !== "earlier"),
  );
  const tag = needTag(item);
  const rows = keep.flatMap((e) =>
    e.rows.map((r): PriceRow => ({
      ...r,
      item: item.key,
      need: tag,
      ...(cheaper ? { cheaper } : {}),
      ...(marked.includes(e) ? { aiNo: true } : {}),
      ...(substitute ? { substitute: true } : {}),
    })),
  );
  for (const h of hand) {
    // Only a checked or estimated price takes a hand price away: one pack of unknown size (a pot per piece) never displaces a checked row.
    const by = regular.some((e) => e.rows.some((r) => priceNeed(r, item, true) !== null && supersedes(h, r)));
    if (by) gone.set(h, (gone.get(h) ?? new Set()).add(tag));
  }
  return rows;
}

/** Splits `gone` into the hand rows that are superseded for every need of their key and those for some needs only (see `FetchedResult`). */
function settle(gone: Gone, items: readonly ShopItem[], out: FetchedResult): void {
  for (const [h, tags] of gone) {
    const all = new Set(items.filter((i) => i.key === h.item).map(needTag));
    const left = [...all].filter((t) => !tags.has(t));
    if (!left.length) out.superseded.add(h);
    else
      out.retagged.set(
        h,
        left.map((t) => ({ ...h, need: t })),
      );
  }
}

/** The fetched rows for a shopping list: see the head for the rules. Without any note it is empty (the plan works as before). */
export function fetchedRows(input: FetchedInput): FetchedResult {
  const out: FetchedResult = { rows: [], superseded: new Set(), retagged: new Map(), stores: dict() };
  const gone: Gone = new Map();
  for (const store of input.stores) {
    const { catalog, state } = readCatalog(ownValue(input.catalogs, store.id));
    if (state) out.stores[store.id] = state;
    if (!catalog) continue;
    const entries = usableEntries(catalog, store.id, input.today, input.includeAppOnly !== false);
    const ready = prepareCatalog(entries);
    for (const item of input.items) out.rows.push(...rowsFor(item, ready, store, input, gone));
  }
  settle(gone, input.items, out);
  return out;
}
