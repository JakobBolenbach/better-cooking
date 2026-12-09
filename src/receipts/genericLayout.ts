// The general reader (ADR 0014, owner decision of 09.12.2026): the last layout for a receipt of any chain, after the chain-specific ones. It reads
// the shape every bon shares (src/receipts/billLayout.ts): item lines `NAME  AMOUNT` with an optional tax class (a letter A-D or a digit 1-4) and an
// optional `EUR` or `€` after the amount, a quantity or weight line under an item, a discount below it, a deposit. The total is a line `Summe`, `Total`,
// `Gesamt` or `Zu zahlen` with an amount; when a second total line follows (`Summe 10,00`, a coupon, `Zu zahlen 9,00`) the amount paid counts and the
// lines between are rows. Only the lines before the total can be items, so the payments, the tax table and the TSE block after it never are. Before
// the total a name that is a total, a tax or a contact word, a card word or a VAT id is skipped even when an amount stands behind it (not a negative
// amount: a coupon stays a row); a masked or grouped card number is never an item. The chain is a common chain named in the head, the lines before the
// first item line (src/receipts/chainNames.ts), else empty, and the review asks for it before Save. Nothing here is checked against a real bon of a chain;
// the sum check in the review is the safeguard, and the review says the general reader read the receipt (parser `generic@1`).
// Tested with invented bons in tests/receipts/genericLayout.test.ts.
import { AMOUNT, paidLine, PAY_LABELS, readBill } from "./billLayout";
import { isItemDiscount } from "./billRules";
import { chainInHead } from "./chainNames";
import { countShape } from "./qtyShape";
import type { ReadResult } from "./types";

export const GENERIC_PARSER = "generic@1";

const CURRENCY = "(?:EUR|€)?";
/** The total line: `Summe 13,05`, `SUMME EUR 13,05`, `Total 13,05 EUR`, `Gesamtbetrag € 13,05`, `Zu zahlen 13,05`. */
export const TOTAL_GENERIC = new RegExp(
  `^(?:summe|endsumme|total|gesamt(?:summe|betrag)?|zu\\s+zahlen|zahlbetrag)\\s*:?\\s*${CURRENCY}\\s*(${AMOUNT})\\s*${CURRENCY}$`,
  "i",
);

/** An item line: name, amount, an optional `EUR` or `€`, an optional tax class (a letter, or a digit as some drugstores print it). */
export const ITEM_GENERIC = new RegExp(`^(.*\\S)\\s+(${AMOUNT})(?:\\s*(?:EUR|€))?(?:\\s+([A-D*1-4]))?$`);

/** Names that are no item although an amount may stand behind them: totals, tax and contact words, a card word, a VAT id (`DE123456789`), a name without a letter. */
const NOT_AN_ITEM = new RegExp(
  "^(?:zwischensumme|summe|total|gesamt|zu\\s+zahlen|zahlbetrag|r(?:ü|ue)ckgeld|gegeben|mwst|mehrwertsteuer|ust|steuer|tel|fax|kasse|bon|kunden\\w*|payback|punkte)\\b" +
    "|\\b(?:karte|card|lidl\\s+plus|deutschlandcard|payback\\s*karte)\\b|\\b[A-Z]{2}\\d{9,11}\\b|^[^\\p{L}]*$",
  "iu",
);
/** A masked (`************1234`) or grouped (`1234 5678`) number in a name is a card or customer number, never an item, whatever its sign. */
const CARD_NUMBER = /\*{3,}\s*\d|\d{4}\s\d{4}/;

/** The head: the lines before the first line with an amount (an item, a total), at most eight; one per line so a head line can be matched whole. */
const headOf = (lines: string[]): string => {
  const end = lines.findIndex((l) => ITEM_GENERIC.test(l.trim()));
  return lines.slice(0, Math.min(end < 0 ? lines.length : end, 8)).join("\n");
};

/** Reads a receipt of any chain from its lines; the reason when there is no total or no item line (the review then has nothing to check). */
export const readGeneric = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: GENERIC_PARSER,
    chainOf: (head) => chainInHead(head) ?? "",
    headOf,
    total: TOTAL_GENERIC,
    item: ITEM_GENERIC,
    paid: paidLine("(?:Geg\\.?\\s+)?", PAY_LABELS),
    looseDate: true,
    attach: isItemDiscount,
    shape: countShape,
    skip: NOT_AN_ITEM,
    skipAlways: CARD_NUMBER,
    settle: true,
    dateAnywhere: true,
    optionalDate: true,
  });
