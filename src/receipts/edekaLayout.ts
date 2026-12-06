// The EDEKA eBon layout (ADR 0014 "Digital receipts by chain", part 4). NOT verified against a real receipt: it is built from the layout
// description in the ADR and from what is publicly known of the bon, and it is tolerant where the sources differ: the payment is its own line
// (`Kartenzahlung EUR 10,88`, `Bar € 20,00`, with or without `Geg.`), the total is `SUMME EUR` or `SUMME €`, the date is dd.mm.yyyy or
// dd.mm.yy with or without the label `Datum`, the time sits next to it or under `Uhrzeit`, and the tax table may start with the gross amount.
// A bon that does not fit is refused with a reason and takes route 2 (ADR 0014). Shared reading is in `billLayout.ts`; tested with invented
// bons in tests/receipts/edekaLayout.test.ts.
import { ITEM_WITH_CLASS, paidLine, readBill, TOTAL_ANY } from "./billLayout";
import type { ReadResult } from "./types";

export const EDEKA_PARSER = "edeka@1";

/** The ways to pay a payment line may start with (after an optional `Geg.`); anything else after SUMME is no payment. */
const PAY =
  "bar|barzahlung|karte|kartenzahlung|kreditkarte|girocard|ec[ -]?karte|ec[ -]?cash|visa|mastercard|maestro|debit|amex|gutschein|guthaben";

/** EDEKA's own market names (EDEKA, E center, E neukauf, E aktiv markt); Marktkauf and Netto are other chains. */
const chainOfHeader = (head: string): string | undefined =>
  /\bEDEKA\b|\bE[ -]?(?:center|neukauf|aktiv markt)\b/i.test(head) ? "EDEKA" : undefined;

/** Reads an EDEKA eBon from its lines; the reason when the lines are not this layout. */
export const readEdeka = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: EDEKA_PARSER,
    chainOf: chainOfHeader,
    total: TOTAL_ANY,
    item: ITEM_WITH_CLASS,
    paid: paidLine("(?:Geg\\.?\\s+)?", PAY),
    looseDate: true,
  });
