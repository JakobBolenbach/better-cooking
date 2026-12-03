// A regular price that is really this week's offer (issue #367, ADR 0012 addendum of 03.12.2026): a chain whose regular prices come from its
// product pages (`ChainSource.regularApart`, Aldi Süd) can meet a weekly special that the page does not mark. The flyer rows of the same run are
// at hand, so a regular row whose product matches a flyer offer (productMatch, either way round, title and brand) at the same price is not kept:
// it would stay a "fresh" regular price for 30 days. No row and no miss; the item is asked again after LATER_DAYS (`later`). Pure.
// Tested in tests/fetchOfferCheck.test.ts.

import type { ChainOutcome, FetchedProduct } from "./chains/types";
import { matchProducts } from "./productMatch";

const cents = (n: number | undefined): number | undefined => (n === undefined ? undefined : Math.round(n * 100));

/** Is the regular row the same product at the same price as one of the flyer offers? */
function sameAsOffer(row: FetchedProduct, offers: readonly FetchedProduct[]): boolean {
  const price = cents(row.price);
  if (price === undefined) return false;
  return offers.some(
    (o) =>
      cents(o.price) === price &&
      (matchProducts(row.title, [{ title: o.title, brand: o.brand }], 1).length > 0 ||
        matchProducts(o.title, [{ title: row.title, brand: row.brand }], 1).length > 0),
  );
}

/** The regular outcome without the rows that equal a current offer; the note says how many. An outcome that read no row is returned as it is. */
export function withoutOffers(regular: ChainOutcome, offers: ChainOutcome | undefined): ChainOutcome {
  if (!offers || !regular.products.length || !offers.products.length) return regular;
  const keep = regular.products.filter((p) => !sameAsOffer(p, offers.products));
  const dropped = regular.products.length - keep.length;
  if (!dropped) return regular;
  const note = `${dropped} regular price(s) equal a current flyer offer and were not kept.`;
  return { ...regular, products: keep, note: [regular.note, note].filter(Boolean).join(" ") };
}
