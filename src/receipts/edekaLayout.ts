// The EDEKA eBon layout (ADR 0014 "Digital receipts by chain", part 4). NOT verified against a real receipt: it is built from the layout
// description in the ADR and from what is publicly known of the bon, and it is tolerant where the sources differ: the payment is its own line
// (`Kartenzahlung EUR 10,88`, `Bar € 20,00`, with or without `Geg.`), the total is `SUMME EUR` or `SUMME €`, the date is dd.mm.yyyy or
// dd.mm.yy with or without the label `Datum`, the time sits next to it or under `Uhrzeit`, and the tax table may start with the gross amount.
// A bon that does not fit is refused with a reason and takes route 2 (ADR 0014). Shared reading is in `billLayout.ts`; tested with invented
// bons in tests/receipts/edekaLayout.test.ts.
import { ITEM_WITH_CLASS, paidLine, PAY_LABELS, readBill, TOTAL_ANY } from "./billLayout";
import { itemDiscountNames } from "./billRules";
import type { ReadResult } from "./types";

export const EDEKA_PARSER = "edeka@1";

/** EDEKA's own market names (EDEKA, E center, E neukauf, E aktiv markt); Marktkauf and Netto are other chains. */
const chainOfHeader = (head: string): string | undefined =>
  /\bEDEKA\b|\bE[ -]?(?:center|neukauf|aktiv markt)\b/i.test(head) ? "EDEKA" : undefined;

/**
 * The names of a discount of one item: the shared rule of billRules.ts (`Rabatt`, `Mengenrabatt`, a percent before or after) plus `Aktionsrabatt`
 * and `Preisvorteil`. Anything else (`DeutschlandCard`, `Gutschein`, `Wertbon`, `Sofortrabatt`, `Treuerabatt`, a coupon, a staff discount) may
 * belong to the whole bon.
 */
const isItemDiscount = itemDiscountNames(["aktionsrabatt", "preisvorteil"]);

/**
 * A negative line below an item is that item's discount only when its name says so (a positive list, as for Kaufland) and, when both lines
 * carry a tax class, the class is the same: the class is necessary, never sufficient, because nearly every EDEKA food line has the same class.
 * Any other negative line stays a row of its own with its class kept, so the tax check of the review still adds up and the user can assign it.
 */
const attach = (name: string, vat: string | undefined, itemVat: string | undefined): boolean =>
  isItemDiscount(name) && (vat === undefined || itemVat === undefined || vat === itemVat);

/** Reads an EDEKA eBon from its lines; the reason when the lines are not this layout. */
export const readEdeka = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: EDEKA_PARSER,
    chainOf: chainOfHeader,
    total: TOTAL_ANY,
    item: ITEM_WITH_CLASS,
    paid: paidLine("(?:Geg\\.?\\s+)?", PAY_LABELS),
    looseDate: true,
    attach,
  });
