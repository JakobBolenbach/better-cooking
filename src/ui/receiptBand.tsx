// The status band of the review, right under the head (ADR 0014 "Review screen and sum check"): one box with what the user must know before Save, in this order:
// the duplicate warning, the problems (date, store), the sum check and the tax table, then quiet notes (picture read by the AI, general reader). It is yellow only for
// a real problem; a note alone leaves it green. The band itself has no live role; a short hidden line announces a change of state. Part of the UI from src/ui/receiptReview.tsx.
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
import { Disclosure } from "./disclosure";
import { Icon } from "./icons";

/** What the review says about the receipt before Save. `problems` turn the band yellow (store or date missing or out of range); `notes` are neutral
 * (where the lines come from, a guessed or unknown store) and leave a matching band green. */
export function hintLines(
  r: Receipt,
  read: Receipt,
  source: ReceiptDraft["source"],
): { problems: string[]; notes: string[] } {
  const chain = safeChain(r.chain);
  const problems: string[] = [];
  const notes: string[] = [];
  // A picture read by the user's own AI: said as one neutral line, before the other notes.
  if (source === "ai-photo") notes.push(tr("receiptsAiCheck"));
  // A missing store blocks Save wherever the receipt came from.
  if (!chain) problems.push(tr("receiptsChainAsk"));
  if (r.parser === GENERIC_PARSER) {
    // The fallback note says the general reader was used, so the plain general-reader note would repeat it.
    notes.push(r.fallbackFrom ? tr("receiptsFallbackNote", { chain: r.fallbackFrom }) : tr("receiptsGenericNote"));
    // The store line is the guess until the user changes the field.
    if (chain && chain === safeChain(read.chain)) notes.push(tr("receiptsChainGuessed", { chain }));
  } else if (chain && !chainKnown(chain) && !isCommonChain(chain)) notes.push(tr("receiptsChainUnknown"));
  // The date hint is for every source: a missing date blocks Save wherever the receipt came from.
  problems.push(...dateHint(r.date));
  // Where the strips of an AI read meet, a line may be doubled or missing: said with the difference.
  if (source === "ai-photo" && difference(r) !== 0) problems.push(tr("receiptsAiEdge"));
  return { problems, notes };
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
  const { problems, notes } = hintLines(r, p.read, p.source);
  const euro = (cents: number) => formatEuro(cents / 100, locale());
  const warn = diff !== 0 || !!p.duplicate || problems.length > 0;
  const mismatch = vatMismatches(r);
  // With a duplicate to read first, a matching total is said quietly after it.
  const sum =
    diff !== 0
      ? tr("receiptsSumOff", { diff: euro(Math.abs(diff)), sum: euro(linesSum(r.lines)), total: euro(r.totalCents) })
      : tr(p.duplicate ? "receiptsSumQuiet" : "receiptsSumOk", { total: euro(r.totalCents) });
  const state = p.duplicate
    ? "receiptsAnnounceDuplicate"
    : diff !== 0
      ? "receiptsAnnounceOff"
      : problems.length > 0
        ? "receiptsAnnounceHint"
        : "receiptsAnnounceOk";
  return (
    <>
      <div class={`rz-hinweis ${warn ? "rz-hinweis-warn" : "rz-hinweis-ok"} rz-bon-band`}>
        <Icon n={warn ? "warnung" : "haken"} large={16} />
        <div class="rz-bon-band-text">
          {p.duplicate && <p>{tr("receiptsDuplicate", { path: p.duplicate })}</p>}
          {p.duplicate && !r.time && (
            <Disclosure
              class="rz-bon-band-mehr"
              closedLabel={tr("receiptsMore")}
              openLabel={tr("receiptsLess")}
              closedAria={tr("receiptsMoreDuplicate")}
              openAria={tr("receiptsLessDuplicate")}
            >
              <p>{tr("receiptsDuplicateWeak")}</p>
            </Disclosure>
          )}
          {problems.map((h) => (
            <p key={h}>{h}</p>
          ))}
          <p>{sum}</p>
          {mismatch.length > 0 && <p>{tr("receiptsVatMismatch", { classes: mismatch.join(", ") })}</p>}
          {notes.map((h) => (
            <p key={h} class="rz-bon-band-note">
              {h}
            </p>
          ))}
        </div>
      </div>
      <div class="rz-sr" role="status" aria-live="polite" aria-atomic="true">
        {tr(state)}
      </div>
    </>
  );
}
