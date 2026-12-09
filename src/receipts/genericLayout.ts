// The general reader (ADR 0014, owner decision of 09.12.2026): the last layout for a receipt of any chain, after the chain-specific ones. It reads
// the shape every bon shares (src/receipts/billLayout.ts): item lines `NAME  AMOUNT` with an optional tax class letter, a quantity or weight line
// under an item, a discount below it, a deposit. The total is a line `Summe`, `Total`, `Gesamt` or `Zu zahlen` with an amount; only the lines
// before it can be items, so the payments, the tax table and the TSE block after it never are. In the lines before the total a name that is a
// total, a tax or a contact line, a VAT id or has no letter is skipped even when an amount stands behind it. The chain is a common chain named in
// the first lines, else empty, and the review asks for it before Save. The date may stand in the head. Nothing here is checked against a real bon
// of a chain; the sum check in the review is the safeguard, and the review says the general reader read the receipt (parser `generic@1`).
// Tested with invented bons in tests/receipts/genericLayout.test.ts.
import { AMOUNT, ITEM_CLASS_OPTIONAL, paidLine, PAY_LABELS, readBill } from "./billLayout";
import { isItemDiscount } from "./billRules";
import { chainInHead } from "./chainNames";
import { kauflandShape } from "./kauflandLayout";
import type { ReadResult } from "./types";

export const GENERIC_PARSER = "generic@1";

const CURRENCY = "(?:EUR|€)?";
/** The total line: `Summe 13,05`, `SUMME EUR 13,05`, `Total 13,05 EUR`, `Gesamtbetrag € 13,05`, `Zu zahlen 13,05`. */
export const TOTAL_GENERIC = new RegExp(
  `^(?:summe|endsumme|total|gesamt(?:summe|betrag)?|zu\\s+zahlen|zahlbetrag)\\s*:?\\s*${CURRENCY}\\s*(${AMOUNT})\\s*${CURRENCY}$`,
  "i",
);

/** Names that are no item although an amount may stand behind them; a VAT id (`DE123456789`) and a name without a letter are none either. */
const NOT_AN_ITEM = new RegExp(
  "^(?:zwischensumme|summe|total|gesamt|zu\\s+zahlen|zahlbetrag|r(?:ü|ue)ckgeld|gegeben|mwst|mehrwertsteuer|ust|steuer|tel|fax|kasse|bon|kunden\\w*|payback|punkte)\\b" +
    "|\\b[A-Z]{2}\\d{9,11}\\b|^[^\\p{L}]*$",
  "iu",
);

/** Reads a receipt of any chain from its lines; the reason when there is no total or no item line (the review then has nothing to check). */
export const readGeneric = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: GENERIC_PARSER,
    chainOf: (head) => chainInHead(head) ?? "",
    total: TOTAL_GENERIC,
    item: ITEM_CLASS_OPTIONAL,
    paid: paidLine("(?:Geg\\.?\\s+)?", PAY_LABELS),
    looseDate: true,
    attach: isItemDiscount,
    shape: kauflandShape,
    skip: NOT_AN_ITEM,
    dateAnywhere: true,
    optionalDate: true,
  });
