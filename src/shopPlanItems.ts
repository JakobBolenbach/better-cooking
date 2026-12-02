// Glue between the notes and the shopping planner (#238, ADR 0012): the open items of the shopping list as planner items (container
// sizes read, rows of one ingredient bundled), the settings of the plan, the price rows with the ones of a general item for a more
// specific list item, and one call that plans from the texts of the two notes. Pure, no Obsidian. Tested in tests/shopPlanItems.test.ts.

import { atHomeFrom } from "./cookFromHome";
import { fetchedRows, type StoreFetch } from "./fetchedRows";
import { estimatedGrams } from "./pieceWeights";
import { parseProductChoices, type ProductChoice } from "./productChoices";
import { isContainer, sizeOf, splitWithSize } from "./containerSize";
import { ingredientKey } from "./ingredientKey";
import { onlyWater } from "./buyName";
import { isWater } from "./water";
import type { Settings } from "./settings";
import { countUnit, parseAmount } from "./shopAmount";
import { planShopping, type PlanRequest, type ShopItem, type ShopResult, type ShopStore } from "./shopPlan";
import { resolveSettings, type PriceRow, type ShopSettings } from "./shopPrices";
import { split } from "./shoppingEdit";
import { readItemLine, type Item } from "./shopping";
import { parseStoresNote, plannerData } from "./storesNote";
import { baseUnit } from "./units";

const SIZE_AT_END = / \([^()]*\d[^()]*\)$/u;

/** A container with a size ("2 Dosen Tomaten (400 g)") is its content (800 g); one without a size ("2 Dosen") is a count. */
function sizedItem(item: Item): Pick<Item, "name" | "amount" | "unit"> & { packOnly?: boolean; container?: string } {
  if (item.amount === undefined || !isContainer(item.unit)) return item;
  const q = splitWithSize(`${item.amount} ${item.unit} ${item.name}`);
  const size = q.size ?? sizeOf(q.rest);
  const pack = size ? parseAmount(size) : null;
  const name = q.rest.replace(SIZE_AT_END, "").trim() || item.name;
  return pack && !pack.loose
    ? { name, amount: item.amount * pack.size, unit: pack.unit, packOnly: true, container: item.unit }
    : { name, amount: item.amount, packOnly: true, container: item.unit };
}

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
function bundle(rows: ShopItem[]): ShopItem[] {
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

/** The open items of the list with their amounts; the key is the one the price book uses (ingredientKey). */
export function shopItemsFromList(text: string): ShopItem[] {
  const byKey = new Map<string, ShopItem[]>();
  for (const line of split(text)) {
    const read = readItemLine(line);
    if (!read || read.checked) continue;
    const { name, amount, unit, packOnly, container } = sizedItem(read);
    // Water of a recipe on a list written before it was left out: not bought, not planned. A line the shopper wrote ("6 Flaschen
    // Wasser", "Wasser" without a recipe) is meant to be bought and stays.
    if (
      !name.trim() ||
      (read.recipes.length && !container && !isContainer(read.unit) && (isWater(name) || onlyWater(name)))
    )
      continue;
    const key = ingredientKey(name) || name.trim().toLowerCase();
    const item: ShopItem = { key, name: name.trim(), ...(amount !== undefined ? { amount } : {}) };
    if (amount !== undefined && unit) item.unit = unit;
    if (packOnly) Object.assign(item, { packOnly: true, ...(container ? { container } : {}) });
    byKey.set(key, [...(byKey.get(key) ?? []), item]);
  }
  return [...byKey.values()].flatMap(bundle);
}

/** The plan's settings as the plugin stores them (a value that is not valid is the default). */
export const shopSettingsOf = (s: Settings): ShopSettings =>
  resolveSettings({
    maxStores: s.shopMaxStores,
    perStoreCost: s.shopStoreCost,
    perKm: s.shopKmCost,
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
}

/** The fetched-prices notes of the stores as the page has them; none: the plan is the one of the price book alone. */
export interface FetchedNotes {
  /** Text of the prices note per store id. */
  catalogs: Record<string, string | undefined>;
  today: string;
  /** The plan's setting "app prices"; default true. */
  includeAppOnly?: boolean;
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
  const { stores, prices } = plannerData(note);
  const items = shopItemsFromList(listText);
  const choices = parseProductChoices(storesText);
  const has = !!notes && Object.values(notes.catalogs).some((t) => t?.trim());
  const found = has
    ? fetchedRows({
        items,
        stores,
        catalogs: notes.catalogs,
        choices,
        hand: prices,
        today: notes.today,
        includeAppOnly: notes.includeAppOnly,
      })
    : undefined;
  const gone = found?.superseded ?? new Set<PriceRow>();
  const part = found?.retagged ?? new Map<PriceRow, PriceRow[]>();
  const named = note.prices.flatMap((e) =>
    e.row && !gone.has(e.row) ? [{ name: e.fields.item.trim(), row: e.row }] : [],
  );
  const own = prices.flatMap((r) => part.get(r) ?? (gone.has(r) ? [] : [r]));
  return {
    items,
    stores,
    prices: [...own, ...(found?.rows ?? []), ...generalPrices(items, named)],
    choices,
    fetched: found?.stores ?? {},
  };
}

/** The plan for a request; `chosen` are the store ids of the mode "chosen". */
export function runPlan(input: PlanInput, req: PlanRequest): ShopResult {
  return planShopping(input.items, input.stores, input.prices, req);
}
