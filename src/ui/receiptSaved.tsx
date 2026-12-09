// The last step of the page "Receipts" (ADR 0014): the receipt is saved. Says what was saved (store, day, amount), not where; the way to the note, to
// the next receipt and to the purchase history. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { locale, tr } from "../i18n";
import { shortDate } from "../mealPlan";
import type { FeedOutcome } from "../receiptsService";
import { formatEuro } from "../storesView";
import { Icon } from "./icons";
import { fedMessage } from "./receiptFeedBox";

export function SavedStep(p: {
  /** What was written (the answer of Save). */
  saved: { chain: string; date: string; totalCents: number };
  path: string;
  fed?: FeedOutcome;
  onOpenNote: (path: string) => void;
  onAnother: () => void;
  /** Opens the purchase history; unset: no button. */
  onHistory?: () => void;
}) {
  const r = p.saved;
  return (
    <>
      <p class="rz-hinweis rz-hinweis-ok" role="status">
        <Icon n="haken" large={16} />
        {tr("receiptsSaved", {
          chain: r.chain,
          date: shortDate(r.date),
          amount: formatEuro(r.totalCents / 100, locale()),
        })}
      </p>
      {p.fed && (
        <p class="rz-leise" role="status">
          {fedMessage(p.fed)}
        </p>
      )}
      <div class="rz-bon-wahl">
        <button type="button" class="rz-knopf rz-knopf-haupt" onClick={p.onAnother}>
          {tr("receiptsAnother")}
        </button>
        <button type="button" class="rz-knopf" onClick={() => p.onOpenNote(p.path)}>
          {tr("receiptsOpenNote")}
        </button>
        {p.onHistory && (
          <button type="button" class="rz-knopf" onClick={p.onHistory}>
            <Icon n="verlauf" large={16} />
            {tr("pageReceiptHistory")}
          </button>
        )}
      </div>
    </>
  );
}
