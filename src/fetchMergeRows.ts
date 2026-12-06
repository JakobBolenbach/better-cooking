// The rows of a prices note as a run makes them from what a chain gave (issue #238, ADR 0012 "Storage"): the Id of a row, an offer row, the "statt" price of an offer as a
// row of Kind `earlier`, a regular row, with the pack amount worked out and a price that is not plausible left out (a missing price is never written as 0). Split out of
// src/fetchMerge.ts. Pure, no Obsidian, no network, no clock. Tested through tests/fetchMerge.test.ts.

import type { FetchedProduct } from "./chains/types";
import { packAmount } from "./packText";
import type { DayRange, OfferRow, RegularRow } from "./priceCatalog";
import { readId, readPrice } from "./priceCatalogCells";
import { catalogId } from "./priceCatalogWrite";

/** An Id for a row: the chain's id with a prefix so offers, regular and earlier rows never share one; a hash when it is not a valid Id. */
export function rowId(prefix: string, id: string): string {
  const own = `${prefix}${id}`;
  return readId(own) ?? catalogId(prefix, id);
}

const plausible = (n: number | undefined): n is number => n !== undefined && readPrice(n.toFixed(2)) !== undefined;

function amountOf(p: FetchedProduct): string {
  return (
    packAmount(p.sizeText, { price: p.price ?? p.appPrice, unitPrice: p.unitPriceText, item: p.title }).amount ?? ""
  );
}

export function offerRow(p: FetchedProduct, week: DayRange): OfferRow | undefined {
  const price = plausible(p.price) ? p.price : undefined;
  const appPrice = plausible(p.appPrice) ? p.appPrice : undefined;
  if (price === undefined && appPrice === undefined) return undefined;
  return {
    product: p.title,
    brand: p.brand ?? "",
    ...(price !== undefined ? { price } : {}),
    ...(appPrice !== undefined ? { appPrice } : {}),
    amount: amountOf(p),
    unitPrice: p.unitPriceText ?? "",
    ...(p.deposit !== undefined && p.deposit >= 0 ? { deposit: p.deposit } : {}),
    from: p.from ?? week.from,
    until: p.until ?? week.until,
    id: rowId("", p.id),
  };
}

/** The struck-through "statt" price of an offer as a row of Kind `earlier` (only when it is above the price the offer shows). */
export function earlierRow(p: FetchedProduct, today: string): RegularRow | undefined {
  const now = p.price ?? p.appPrice;
  if (!plausible(p.earlier) || now === undefined || p.earlier <= now) return undefined;
  return {
    product: p.title,
    brand: p.brand ?? "",
    price: p.earlier,
    amount: amountOf(p),
    unitPrice: "",
    seen: today,
    kind: "earlier",
    id: rowId("e-", p.id),
    page: "",
  };
}

export function regularRow(p: FetchedProduct, today: string): RegularRow | undefined {
  if (p.kind !== "regular" || !plausible(p.price)) return undefined;
  return {
    product: p.title,
    brand: p.brand ?? "",
    price: p.price,
    amount: amountOf(p),
    unitPrice: p.unitPriceText ?? "",
    ...(p.deposit !== undefined && p.deposit >= 0 ? { deposit: p.deposit } : {}),
    seen: today,
    kind: "regular",
    id: rowId("r-", p.id),
    page: p.page ?? "",
  };
}
