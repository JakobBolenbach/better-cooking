// The EDEKA eBon layout (ADR 0014 "Digital receipts by chain", part 4). NOT verified against a real receipt: it is built from the layout
// description in the ADR and from what is publicly known of the bon, and it is tolerant where the sources differ: the payment is its own line
// (`Kartenzahlung EUR 10,88`, `Bar € 20,00`, with or without `Geg.`), the total is `SUMME EUR` or `SUMME €`, the date is dd.mm.yyyy or
// dd.mm.yy with or without the label `Datum`, the time sits next to it or under `Uhrzeit`, and the tax table may start with the gross amount.
// A bon that does not fit is refused with a reason and takes route 2 (ADR 0014). Shared reading is in `billLayout.ts`; tested with invented
// bons in tests/receipts/edekaLayout.test.ts.
import { ITEM_WITH_CLASS, paidLine, PAY_LABELS, readBill, TOTAL_ANY } from "./billLayout";
import { isItemDiscount } from "./billRules";
import type { ReadResult } from "./types";

export const EDEKA_PARSER = "edeka@1";

/** EDEKA's own market names (EDEKA, E center, E neukauf, E aktiv markt); Marktkauf and Netto are other chains. */
const chainOfHeader = (head: string): string | undefined =>
  /\bEDEKA\b|\bE[ -]?(?:center|neukauf|aktiv markt)\b/i.test(head) ? "EDEKA" : undefined;

/** A negative line of the whole bon (a coupon, a card or staff discount), whatever its tax class. */
const BON_LEVEL = /coupon|\bbon|mitarbeiter|\bcard|karte|payback/i;

/**
 * A negative line below an item is that item's discount when it is no discount of the whole bon and either has the item's tax class or, with no
 * class to compare, is an item discount by name. A line of another class stays a row of its own, with its class kept, so the tax check of the
 * review still adds up (a discount of the whole bon is not the last item's).
 */
const attach = (name: string, vat: string | undefined, itemVat: string | undefined): boolean =>
  !BON_LEVEL.test(name) && (vat !== undefined && itemVat !== undefined ? vat === itemVat : isItemDiscount(name));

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
