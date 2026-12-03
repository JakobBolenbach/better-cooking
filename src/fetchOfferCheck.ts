// A regular price that is really a current offer (issue #367, ADR 0012 addendum of 03.12.2026): a chain whose regular prices come from its
// product pages (`ChainSource.regularApart`, Aldi Süd) can meet a weekly special that the page does not mark. The merge (src/fetchMerge.ts) knows
// the current offers of the chain's note (the rows of this run, or the fresh ones the note holds when the offers part did not run), so a regular
// row whose product matches such an offer (productMatch, either way round, title and brand) at the same price is not kept: it would stay a "fresh"
// regular price for 30 days. Every offer counts, with or without a struck-through earlier price: a flyer line without one cannot be told from
// a special the page does not mark, and a regular price that is dropped by mistake costs only a price that the offer itself gives for its week.
// No row and no miss for such an item; it is reported as `later` (asked again after LATER_DAYS, so it does not use the budget every run). Pure.
// Tested in tests/fetchApart.test.ts.

import type { ChainOutcome, FetchedProduct } from "./chains/types";
import { matchProducts } from "./productMatch";

/** What of an offer the check needs: its title, brand and price (an app-only offer has none). */
export interface OfferLike {
  title: string;
  brand?: string;
  price?: number;
}

const cents = (n: number | undefined): number | undefined => (n === undefined ? undefined : Math.round(n * 100));

/** Is the regular row the same product at the same price as one of the offers? */
function sameAsOffer(row: FetchedProduct, offers: readonly OfferLike[]): boolean {
  const price = cents(row.price);
  if (price === undefined) return false;
  return offers.some(
    (o) =>
      cents(o.price) === price &&
      (matchProducts(row.title, [{ title: o.title, brand: o.brand }], 1).length > 0 ||
        matchProducts(o.title, [{ title: row.title, brand: row.brand }], 1).length > 0),
  );
}

/**
 * The regular outcome without the rows that equal a current offer; the note says how many, and the items of the dropped rows come back as `later`.
 * An outcome that read no row, or no offers to compare with, is returned as it is.
 */
export function withoutOffers(regular: ChainOutcome, offers: readonly OfferLike[]): ChainOutcome {
  if (!regular.products.length || !offers.length) return regular;
  const dropped = regular.products.filter((p) => sameAsOffer(p, offers));
  if (!dropped.length) return regular;
  const keep = regular.products.filter((p) => !dropped.includes(p));
  const later = [...new Set([...(regular.later ?? []), ...dropped.flatMap((p) => (p.item ? [p.item] : []))])];
  const note = `${dropped.length} regular price(s) equal a current offer and were not kept.`;
  return {
    ...regular,
    products: keep,
    ...(later.length ? { later } : {}),
    note: [regular.note, note].filter(Boolean).join(" "),
  };
}
