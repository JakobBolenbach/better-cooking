// Reference prices "Richtpreis" (issue #337, ADR 0012 D9): for a list item that no chain of the plan prices, a chain-neutral estimate from the REGULAR prices of any
// fetched chain, in this order: the Aldi Nord catalog (national), Globus regular prices, Fristo's permanent prices (drinks; Fristo sells nothing else). The first
// chain of the order that prices the item gives the price; it is shown "≈ ... Richtpreis (Aldi Nord)" and summed apart ("davon geschätzt"). It never takes the
// place of a chain's own price: the item stays "missing" for coverage, ranking and tie-break (the plan only reads `elsewhere` from the chains of the plan),
// and a missing price is never 0. Offers and "statt" prices are no reference (not a price one can count on). A substitute product (src/productSubstitute.ts) is a
// reference only when no reference chain has a real usable row for the item; the line then carries `substitute` and is marked "Ersatz: ..., geschätzt" like a chain's. The rows come from the chains' notes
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

/** The chain the reference fetch asks (ADR 0012 D9): the first of the order; the others are only read when a note of them exists. */
export const FETCHED_REFERENCE_ID = REFERENCE_CHAINS[0].id;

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

/** The sources of the chains that have a readable note, in the order of the preference; a chain without a note or without a regular row is left out. */
export function referenceSources(input: ReferenceInput): ReferenceSource[] {
  const out: ReferenceSource[] = [];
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
      regularOnly: true,
      ...(input.includeAppOnly !== undefined ? { includeAppOnly: input.includeAppOnly } : {}),
    });
    const rows = found.rows.filter((r) => !isOffer(r) && !r.earlier);
    if (rows.length) out.push({ id, name, rows });
  }
  return out;
}

/** A reference price for an item: the chain that gave it and the line as the plan shows a line (the price is for the need, in packs). */
export interface ReferencePrice {
  chain: string;
  line: PlanLine;
}

/** The first chain of the order that prices the item with a real product, else the first with a substitute product (marked on the line), else with an ai-no row, or null: then the item has no price at all. */
export function referenceFor(
  item: ShopItem,
  sources: readonly ReferenceSource[],
  s: ShopSettings,
  today: string,
): ReferencePrice | null {
  const pass = (keep: (r: PriceRow) => boolean): ReferencePrice | null => {
    for (const src of sources) {
      const rows = src.rows.filter(keep);
      const priced = rows.length ? usablePrices(item, rows, s, today).get(referenceStoreId(src.id)) : undefined;
      if (priced) return { chain: src.name, line: lineOf(item, priced) };
    }
    return null;
  };
  // real (no substitute, no ai-no row), then a substitute (the approved estimate), then an ai-no row (the last resort)
  return pass((r) => !r.substitute && !r.aiNo) ?? pass((r) => !r.aiNo) ?? pass(() => true);
}
