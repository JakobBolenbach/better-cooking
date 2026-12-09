// The status band of the review, right under the head (ADR 0014 "Review screen and sum check"): one box with what the user must know before Save, in this order:
// the hints (date, store, general reader, picture read by the AI), the duplicate warning, the sum check and the tax table. It is green only when there is
// nothing to warn about. The band itself has no live role; a short hidden line announces a change of state. Part of the UI from src/ui/receiptReview.tsx.
import { locale, tr } from "../i18n";
import { todayIso } from "../parse";
import { dateProblem } from "../receipts/dateForms";
import { chainKnown, safeChain } from "../receiptNote";
import type { ReceiptDraft } from "../receiptsService";
import { isCommonChain } from "../receipts/chainNames";
import { GENERIC_PARSER } from "../receipts/genericLayout";
import { difference, linesSum, vatMismatches } from "../receipts/sumCheck";
import type { Receipt } from "../receipts/types";
import { formatEuro } from "../storesView";
import { Icon } from "./icons";

/** What the user must do or know before Save: the store and that the lines are to be checked (general reader, AI picture), and the date for every source. */
export function hintLines(r: Receipt, read: Receipt, source: ReceiptDraft["source"]): string[] {
  const chain = safeChain(r.chain);
  const lines =
    r.parser === GENERIC_PARSER
      ? [
          tr("receiptsGenericNote"),
          ...(r.fallbackFrom ? [tr("receiptsFallbackNote", { chain: r.fallbackFrom })] : []),
          // The store line is the guess until the user changes the field.
          ...(!chain
            ? [tr("receiptsChainAsk")]
            : chain === safeChain(read.chain)
              ? [tr("receiptsChainGuessed", { chain })]
              : []),
        ]
      : chain && !chainKnown(chain) && !isCommonChain(chain)
        ? [tr("receiptsChainUnknown")]
        : [];
  // A picture read by the user's own AI: the lines are the model's, and where the strips meet a line may be doubled or missing (said first when the sum is off).
  const ai =
    source === "ai-photo" ? [tr("receiptsAiCheck"), ...(difference(r) !== 0 ? [tr("receiptsAiEdge")] : [])] : [];
  // The date hint is for every source: a missing date blocks Save wherever the receipt came from.
  return [...ai, ...lines, ...dateHint(r.date)];
}

/** The hint for a date that is missing or out of range; a missing date blocks Save wherever the receipt came from, so do an out-of-range one. */
const dateHint = (date: string): string[] => {
  const why = dateProblem(date, todayIso());
  return why === "missing" ? [tr("receiptsDateAsk")] : why === "range" ? [tr("receiptsDateRange")] : [];
};

export function StatusBand(p: {
  r: Receipt;
  read: Receipt;
  source: ReceiptDraft["source"];
  duplicate: string | undefined;
}) {
  const { r } = p;
  const diff = difference(r);
  const hints = hintLines(r, p.read, p.source);
  const euro = (cents: number) => formatEuro(cents / 100, locale());
  const warn = diff !== 0 || !!p.duplicate || hints.length > 0;
  const mismatch = vatMismatches(r);
  // With a duplicate to read first, a matching total is said quietly after it.
  const sum =
    diff !== 0
      ? tr("receiptsSumOff", { diff: euro(Math.abs(diff)), sum: euro(linesSum(r.lines)), total: euro(r.totalCents) })
      : tr(p.duplicate ? "receiptsSumQuiet" : "receiptsSumOk", { total: euro(r.totalCents) });
  const state = p.duplicate ? "receiptsAnnounceDuplicate" : diff !== 0 ? "receiptsAnnounceOff" : "receiptsAnnounceOk";
  return (
    <>
      <div class={`rz-hinweis ${warn ? "rz-hinweis-warn" : "rz-hinweis-ok"} rz-bon-band`}>
        <Icon n={warn ? "warnung" : "haken"} large={16} />
        <div class="rz-bon-band-text">
          {hints.map((h) => (
            <p key={h}>{h}</p>
          ))}
          {p.duplicate && (
            <p>
              {tr("receiptsDuplicate", { path: p.duplicate })} {!r.time && tr("receiptsDuplicateWeak")}
            </p>
          )}
          <p>{sum}</p>
          {mismatch.length > 0 && <p>{tr("receiptsVatMismatch", { classes: mismatch.join(", ") })}</p>}
        </div>
      </div>
      <div class="rz-sr" role="status" aria-live="polite" aria-atomic="true">
        {tr(state)}
      </div>
    </>
  );
}
