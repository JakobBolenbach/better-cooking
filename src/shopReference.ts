// Reference prices "Richtpreis" (issue #337, ADR 0012 D9): for a list item that no chain of the plan prices, a chain-neutral estimate from the REGULAR prices of any
// fetched chain, in this order: the Aldi Nord catalog (national), Globus regular prices, Fristo's permanent prices (drinks; Fristo sells nothing else). The first
// chain of the order that prices the item gives the price; it is shown "≈ ... Richtpreis (Aldi Nord)" and summed apart ("davon geschätzt"). It never takes the
// place of a chain's own price: the item stays "missing" for coverage, ranking and tie-break (the plan only reads `elsewhere` from the chains of the plan),
// and a missing price is never 0. Offers and "statt" prices are no reference (they are not a price one can count on). The rows come from the chains' notes
// through the same matching, packs and mixed-pack search as every other price (src/fetchedRows.ts, src/shopPrices.ts). Pure, no Obsidian, no network.
// Tested in tests/shopReference.test.ts.

import { fetchedRows } from "./fetchedRows";
import type { ProductChoice } from "./productChoices";
import { lineOf } from "./shopPlanBuild";
import type { PlanLine, ShopItem } from "./shopPlanTypes";
import { isOffer, usablePrices, type PriceRow, type ShopSettings } from "./shopPrices";

/** The chains whose regular prices serve as reference, in the order of the preference. */
export const REFERENCE_CHAINS: readonly { id: string; name: string }[] = [
  { id: "aldi-nord", name: "Aldi Nord" },
  { id: "globus", name: "Globus" },
  { id: "fristo", name: "Fristo" },
];

/** The store id of a reference chain's rows: no real store can have it. */
export const referenceStoreId = (chainId: string): string => `ref:${chainId}`;

/** The regular rows of one fetched chain for the list's items. */
export interface ReferenceSource {
  id: string;
  name: string;
  rows: PriceRow[];
}

export interface ReferenceInput {
  items: ShopItem[];
  /** The text of the chains' prices notes by chain id. */
  catalogs: Record<string, string | undefined>;
  choices: readonly ProductChoice[];
  today: string;
  includeAppOnly?: boolean;
}

/** The chain the reference fetch asks (ADR 0012 D9): the first of the order; the others are only read when a note of them exists. */
export const FETCHED_REFERENCE_ID = REFERENCE_CHAINS[0].id;

/** The sources of the chains that have a readable note, and the titles of the products of every such note (also of one without a regular row). */
export interface ReferenceScan {
  sources: ReferenceSource[];
  notes: { id: string; name: string; titles: string[] }[];
}

/** The sources of the chains that have a readable note, in the order of the preference; a chain without a note or without a regular row is left out. */
export const referenceSources = (input: ReferenceInput): ReferenceSource[] => referenceScan(input).sources;

export function referenceScan(input: ReferenceInput): ReferenceScan {
  const out: ReferenceSource[] = [];
  const notes: ReferenceScan["notes"] = [];
  for (const { id, name } of REFERENCE_CHAINS) {
    const text = input.catalogs[id];
    if (!text?.trim()) continue;
    const store = referenceStoreId(id);
    const found = fetchedRows({
      items: input.items,
      stores: [{ id: store, name }],
      catalogs: { [store]: text },
      choices: input.choices,
      hand: [],
      today: input.today,
      ...(input.includeAppOnly !== undefined ? { includeAppOnly: input.includeAppOnly } : {}),
    });
    const rows = found.rows.filter((r) => !isOffer(r) && !r.earlier);
    if (rows.length) out.push({ id, name, rows });
    if (found.stores[store]?.state === "ok") notes.push({ id, name, titles: found.titles[store] ?? [] });
  }
  return { sources: out, notes };
}

/** A reference price for an item: the chain that gave it and the line as the plan shows a line (the price is for the need, in packs). */
export interface ReferencePrice {
  chain: string;
  line: PlanLine;
}

/** The first chain of the order that prices the item, or null: then the item has no price at all. */
export function referenceFor(
  item: ShopItem,
  sources: readonly ReferenceSource[],
  s: ShopSettings,
  today: string,
): ReferencePrice | null {
  for (const src of sources) {
    const priced = usablePrices(item, src.rows, s, today).get(referenceStoreId(src.id));
    if (priced) return { chain: src.name, line: lineOf(item, priced) };
  }
  return null;
}
