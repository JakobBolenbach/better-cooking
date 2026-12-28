// Glue between the notes and the shopping planner (#238, ADR 0012): the open items of the shopping list as planner items (container
// sizes read, rows of one ingredient bundled), the settings of the plan, the price rows with the ones of a general item for a more
// specific list item, and one call that plans from the texts of the two notes. Pure, no Obsidian. Tested in tests/shopPlanItems.test.ts.

import { atHomeFrom } from "./cookFromHome";
import { fetchedRows, type StoreFetch } from "./fetchedRows";
import { headersOf } from "./fetchMerge";
import { keyChoices, keyerOf, type ChainKeyer } from "./chainKeys";
import { chainPlanData, type ChainPlanData } from "./chainPlanInput";
import { parseProductChoices, type ProductChoice } from "./productChoices";
import { parseItemPins, type ItemPin } from "./itemStorePins";
import { pinCauses, type PinWhy } from "./pinCauses";
import { needsInput } from "./nearHint";
import { planStops } from "./stopsPlan";
import { isContainer, sizeOf, splitWithSize } from "./containerSize";
import { ingredientKey } from "./ingredientKey";
import { pieceUnit } from "./pieceWeights";
import { baseUnit } from "./units";
import { isSizedPieceUnit, isYeastPacket } from "./unitConversion";
import { boughtAs, eggsNeeded, type EggPart } from "./buyAs";
import { onlyWater } from "./buyName";
import { isWater } from "./water";
import type { Settings } from "./settings";
import { parseAmount } from "./shopAmount";
import { bundle } from "./shopBundle";
import { referenceFor, referenceSources, type ReferenceSource } from "./shopReference";
import { planSources, type PlanSources } from "./shopPlanSources";
import {
  planSearch,
  type PlanPicker,
  type PlanRequest,
  type ShopItem,
  type ShopResult,
  type ShopStore,
} from "./shopPlan";
import { resolveSettings, type PriceRow, type ShopSettings } from "./shopPrices";
import { split } from "./shoppingEdit";
import { readItemLine, type Item } from "./shopping";
import { parseStoresNote, plannerData } from "./storesNote";
import { chainTargets, placeOfText } from "./chainUse";
import { foundRegionsFor, searchesFor, type RegionsByChain, type SearchState } from "./searchState";
import { dict, ownValue } from "./ownKeys";

export { amountKind } from "./shopBundle";

const SIZE_AT_END = / \([^()]*\d[^()]*\)$/u;

/**
 * A container with a size ("2 Dosen Tomaten (400 g)") is its content (800 g); one without a size ("2 Dosen") is a count. A cup, cube or
 * packet with a size written on the line ("1 Becher Joghurt (500 g)") is its content too, instead of the typical size of the table; it is
 * the goods themselves, so it adds to loose amounts ("200 g Joghurt").
 */
function sizedItem(item: Item): Pick<Item, "name" | "amount" | "unit"> & { packOnly?: boolean; container?: string } {
  const container = isContainer(item.unit);
  if (item.amount === undefined || !(container || isSizedPieceUnit(item.unit))) return item;
  const q = splitWithSize(`${item.amount} ${item.unit} ${item.name}`, (u) => isContainer(u) || isSizedPieceUnit(u));
  const size = q.size ?? sizeOf(q.rest);
  const pack = size ? parseAmount(size) : null;
  // A bracket of a cup or slice that is no weight or volume ("(2 cm)", "(3,5 %)") is a note: the line stays as it is.
  if (!container && !(pack && !pack.loose && ["g", "ml"].includes(baseUnit(pack.unit)[0]))) return item;
  const name = q.rest.replace(SIZE_AT_END, "").trim() || item.name;
  if (pack && !pack.loose) {
    const sized = { name, amount: item.amount * pack.size, unit: pack.unit };
    return container ? { ...sized, packOnly: true, container: item.unit } : sized;
  }
  return container ? { name, amount: item.amount, packOnly: true, container: item.unit } : { ...item, name };
}

/** What one list line is for the planner: an item of its own, a part of the eggs (bought as a whole), or nothing (water of a recipe, no name). */
type Entry = { item: ShopItem } | { egg: EggPart } | undefined;

function entryOf(read: Item): Entry {
  const sized = sizedItem(read);
  const { name, amount, unit, packOnly, container } = sized;
  // Water of a recipe on a list written before it was left out: not bought, not planned. A line the shopper wrote
  // ("6 Flaschen Wasser", "Wasser" without a recipe) is meant to be bought and stays.
  if (
    !name.trim() ||
    (read.recipes.length && !container && !isContainer(read.unit) && (isWater(name) || onlyWater(name)))
  )
    return undefined;
  // A part is bought as the whole (src/buyAs.ts): the plan asks for eggs and lemons, the list line stays as written.
  const whole = packOnly ? undefined : boughtAs({ name, amount, unit, recipes: read.recipes.length });
  if (whole?.part) return { egg: { part: whole.part, amount: whole.amount, recipes: read.recipes } };
  if (whole)
    return {
      item: { key: ingredientKey(whole.name) || whole.name.toLowerCase(), name: whole.name, amount: whole.amount },
    };
  const key = ingredientKey(name) || name.trim().toLowerCase();
  const item: ShopItem = { key, name: name.trim(), ...(amount !== undefined ? { amount } : {}) };
  // A stalk of an item with a piece weight is a piece: the exact price per piece is used before any estimate by weight.
  const each = pieceUnit(key, unit);
  if (amount !== undefined && each) item.unit = each;
  if (amount !== undefined && unit && isYeastPacket(unit, name)) item.packet = unit;
  if (packOnly) Object.assign(item, { packOnly: true, ...(container ? { container } : {}) });
  return { item };
}

/**
 * The planner's items of the list text and where each open line went. `lines` are the open lines as written, in order; `itemOf[n]` is the item (its place in `items`,
 * which is the place the plan's lines and missing items name) the n-th open line is part of: `null` for a line the plan leaves out on purpose (water of a recipe,
 * no name), `undefined` for none. A line that gave way inside its group (a sprig next to grams, a line without amount) belongs to the item that took its place.
 */
export interface ListItems {
  items: ShopItem[];
  lines: string[];
  itemOf: (number | null | undefined)[];
}

export function listItems(text: string): ListItems {
  const byKey = new Map<string, ShopItem[]>();
  const lines: string[] = [];
  const keys: (string | null)[] = [];
  const eggParts: EggPart[] = [];
  const eggLines: number[] = [];
  const add = (item: ShopItem): void => {
    byKey.set(item.key, [...(byKey.get(item.key) ?? []), item]);
  };
  for (const line of split(text)) {
    const read = readItemLine(line);
    if (!read || read.checked) continue;
    const n = lines.push(line) - 1;
    const e = entryOf(read);
    keys[n] = !e ? null : "item" in e ? e.item.key : ingredientKey("Eier");
    if (!e) continue;
    if ("item" in e) add({ ...e.item, from: [n] });
    else {
      eggParts.push(e.egg);
      eggLines.push(n);
    }
  }
  if (eggParts.length) add({ key: ingredientKey("Eier"), name: "Eier", amount: eggsNeeded(eggParts), from: eggLines });
  const bundled = [...byKey.values()].flatMap(bundle);
  const itemOf: ListItems["itemOf"] = lines.map((_, n) => (keys[n] === null ? null : undefined));
  bundled.forEach((it, i) => it.from?.forEach((n) => (itemOf[n] = i)));
  // A line that gave way is part of the item that took its place (see `adopt` in src/shopBundle.ts); only a key whose items hold no line at all is left without.
  return { items: bundled.map(({ from: _f, ...rest }) => rest), lines, itemOf };
}

/** The open items of the list with their amounts; the key is the one the price book uses (ingredientKey). */
export const shopItemsFromList = (text: string): ShopItem[] => listItems(text).items;

/** The plan's settings as the plugin stores them (a value that is not valid is the default). */
export const shopSettingsOf = (s: Settings): ShopSettings =>
  resolveSettings({
    maxStores: s.shopMaxStores,
    perStoreCost: s.shopStoreCost,
    perKm: s.shopKmCost,
    minSaving: s.shopMinSaving,
    includeAppOnly: s.shopAppPrices,
    oldAfterDays: s.shopOldDays,
  });

export interface PlanInput {
  items: ShopItem[];
  stores: ShopStore[];
  prices: PriceRow[];
  /** The product choices of the Stores note (src/productChoices.ts), for the lines that name a fetched product. */
  choices: ProductChoice[];
  /** Per store id with a fetched-prices note: readable or damaged (src/fetchedRows.ts). Empty without any such note. */
  fetched: Record<string, StoreFetch>;
  /** The place of the Stores note (the start and end of the tour) and its text (the origin of the Google Maps link on a computer); none without a place. */
  home?: ChainPlanData["home"];
  homeText?: string;
  /** Chains whose search failed and that the region rule excludes: named in the plan ("search failed"), priced only as reference. */
  searchFailed?: string[];
  /** Ids of the stores that are candidates although the user does not use them (src/chainPlanInput.ts, rule 3). */
  outOfUse?: string[];
  /** The regular prices of the fetched chains for the items, in the order of preference (src/shopReference.ts). */
  reference?: ReferenceSource[];
  /** Why a choice by hand may name a store the planner cannot use, per store name of the choices (src/pinCauses.ts); only for the stores some item is chosen at. */
  pinWhy?: Record<string, PinWhy>;
  /** What the plan searched per chain, for the summary above "Not in this plan" (src/shopPlanSources.ts). */
  sources?: PlanSources;
}

/** The items with the store the user pinned them to (#659): the pin of an item is found by the item's key, its store read as the chain's name where it names a stop, a store or a chain. */
function withPins(items: ShopItem[], pins: readonly ItemPin[], keyer: ChainKeyer): ShopItem[] {
  if (pins.length === 0) return items;
  const by = new Map(pins.map((p) => [ingredientKey(p.item), keyer.refOf(p.store)?.name ?? p.store] as const));
  return items.map((it) => (by.has(it.key) ? { ...it, pin: by.get(it.key) } : it));
}

/** The fetched-prices notes of the stores as the page has them; none: the plan is the one of the price book alone. */
export interface FetchedNotes {
  /** Text of the prices note per store id. */
  catalogs: Record<string, string | undefined>;
  today: string;
  /** The plan's setting "app prices"; default true. */
  includeAppOnly?: boolean;
  /** The answer of the last store search per chain for this place and radius (candidate rule (3), src/chainCandidates.ts); tests give it directly. */
  searches?: Record<string, SearchState | undefined>;
  /** The record the device keeps (src/searchState.ts); it counts only for the place and radius of the Stores note. */
  searchRecord?: unknown;
  /** Leaves out the reference sources (src/shopReference.ts): for a caller that only asks which items no candidate prices. */
  withoutReference?: boolean;
  /** Leaves out only the summary of what was searched (it asks the fetch targets, which ask the visited markets): the reference estimate stays. For the plan a visited market is worked out from (src/visitedMarkets.ts). */
  withoutSources?: boolean;
  /** The stop ids the plan visits by chain id (src/visitedMarkets.ts): the markets the summary says a run asks. */
  visited?: Readonly<Record<string, string>>;
}

/**
 * A price for a general item (Mehl) is a fallback for a more specific list item the same way the list counts what is at home
 * (src/cookFromHome.ts, when in doubt different: Weizenmehl yes, Dinkelmehl no): only packs, only for a store without a price of
 * its own for the item, and the copy says which price it is.
 */
function generalPrices(items: ShopItem[], named: { name: string; row: PriceRow }[]): PriceRow[] {
  const out: PriceRow[] = [];
  const checks = new Map<string, (name: string) => boolean>();
  for (const { name, row } of named) {
    // Only a readable pack: loose goods ("per kg") are the price of that item, not of a more specific one.
    const pack = parseAmount(row.amount ?? "");
    if (!pack || pack.loose) continue;
    const covers = checks.get(name) ?? atHomeFrom([name]);
    checks.set(name, covers);
    for (const it of items)
      if (row.item !== it.key && covers(it.name)) out.push({ ...row, item: it.key, label: name, fallback: true });
  }
  return out;
}

/**
 * What the planner takes from the two notes ("" for a missing note) and, when given, the fetched-prices notes of the stores: their rows
 * join the price book's (one pool), and a hand-written regular price that a newer fetched one supersedes is left out, also as a general
 * item's fallback (src/fetchedRows.ts). Without a prices note the result is the one of the price book alone.
 */
export function planInput(listText: string, storesText: string, notes?: FetchedNotes): PlanInput {
  const note = parseStoresNote(storesText);
  const keyer = keyerOf(storesText);
  const headers = headersOf(notes?.catalogs ?? {});
  const place = placeOfText(storesText);
  const searches = notes?.searches ?? searchesFor(notes?.searchRecord, place.coords, place.radius);
  const regionsFound: RegionsByChain = foundRegionsFor(notes?.searchRecord, place.coords, place.radius);
  const { stores, chains, prices, rowMap, home, homeText, searchFailed, outOfUse } = chainPlanData(
    note,
    keyer,
    storesText,
    plannerData(note),
    { headers, searches, ...(notes ? { today: notes.today } : {}) },
  );
  const items = withPins(shopItemsFromList(listText), parseItemPins(storesText), keyer);
  const choices = keyChoices(parseProductChoices(storesText), keyer);
  const pinned = items.flatMap((it) => (it.pin ? [it.pin] : []));
  const has = !!notes && Object.values(notes.catalogs).some((t) => t?.trim());
  // The notes are the chains' (chain id to text); the planner knows its chain candidates by `candidateId`.
  const catalogs = dict([...chains].map(([id, ref]) => [id, ownValue(notes?.catalogs ?? {}, ref.id)] as const));
  const found = has
    ? fetchedRows({
        items,
        stores: stores.filter((s) => chains.has(s.id)),
        catalogs,
        choices,
        hand: prices,
        today: notes.today,
        includeAppOnly: notes.includeAppOnly,
      })
    : undefined;
  const gone = found?.superseded ?? new Set<PriceRow>();
  const part = found?.retagged ?? new Map<PriceRow, PriceRow[]>();
  const named = note.prices.flatMap((e) => {
    const row = e.row && rowMap.get(e.row);
    return row && !gone.has(row) ? [{ name: e.fields.item.trim(), row }] : [];
  });
  const own = prices.flatMap((r) => part.get(r) ?? (gone.has(r) ? [] : [r]));
  return {
    items,
    stores,
    prices: [...own, ...(found?.rows ?? []), ...generalPrices(items, named)],
    choices,
    fetched: found?.stores ?? {},
    ...(home ? { home } : {}),
    ...(homeText ? { homeText } : {}),
    searchFailed,
    outOfUse,
    ...(pinned.length
      ? {
          pinWhy: pinCauses(new Set(pinned), keyer, {
            place,
            stops: planStops(storesText).stops.map((x) => x.stop),
            input: !needsInput(storesText),
            ctx: { headers, searches, ...(notes ? { today: notes.today } : {}) },
          }),
        }
      : {}),
    reference:
      has && !notes.withoutReference
        ? referenceSources({
            items,
            catalogs: notes.catalogs,
            choices,
            today: notes.today,
            includeAppOnly: notes.includeAppOnly,
          })
        : [],
    // Only the page's plan says what it searched; a caller that asks which items no candidate prices does not need it.
    ...(notes?.withoutReference || notes?.withoutSources
      ? {}
      : {
          sources: planSources({
            chains,
            catalogs: notes?.catalogs ?? {},
            headers,
            // What a run fetches, the way the fetch bar and the run find it: a candidate by rule 3 with no stop in use is a `wide` target (offers only).
            targets: chainTargets(
              storesText,
              headers,
              notes?.today ?? "",
              false,
              searches,
              regionsFound,
              notes?.visited,
            ),
            ...(notes ? { today: notes.today } : {}),
          }),
        }),
  };
}

/** The plan for a request, as the search done once and the choice of the variant to show (`req.storeCount` is not used here); `chosen` are the store ids of the mode "chosen". */
export function runPlanSearch(input: PlanInput, req: PlanRequest): PlanPicker {
  const sources = input.reference ?? [];
  const s = resolveSettings(req.settings);
  // The reference price of an item is what a missing one counts in the ranking when no candidate sells it (D9); worked out once per item, and only for the items asked for.
  const memo = new Map<number, number | undefined>();
  const estimate = (i: number): number | undefined => {
    if (!memo.has(i))
      memo.set(i, input.items[i] ? referenceFor(input.items[i], sources, s, req.today)?.line.price : undefined);
    return memo.get(i);
  };
  return planSearch(input.items, input.stores, input.prices, {
    ...(input.home ? { home: input.home } : {}),
    ...(sources.length ? { estimate } : {}),
    ...req,
  });
}

/** The plan for a request; `chosen` are the store ids of the mode "chosen". */
export const runPlan = (input: PlanInput, req: PlanRequest): ShopResult => runPlanSearch(input, req)(req.storeCount);
