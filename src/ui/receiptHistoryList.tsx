// The list "Purchases" of the page "Purchase history" (src/ui/receiptHistoryPage.tsx): the receipts of the chosen year, newest first;
// a tap opens the note. View only, no Obsidian.
import { locale, tr } from "../i18n";
import { shortDate } from "../mealPlan";
import type { HistoryReceipt } from "../receiptHistory";
import { formatEuro } from "../storesView";

/** Newest first; on one day the later path first, so the order does not change from read to read. */
export const newestFirst = (receipts: readonly HistoryReceipt[]): HistoryReceipt[] =>
  [...receipts].sort((a, b) => b.date.localeCompare(a.date) || b.path.localeCompare(a.path));

export function PurchaseList(p: { receipts: readonly HistoryReceipt[]; onOpen: (path: string) => void }) {
  return (
    <section class="rz-vl-gruppe" aria-label={tr("receiptHistoryList")}>
      <h2 class="rz-vl-titel">{tr("receiptHistoryList")}</h2>
      <ul class="rz-vl-liste">
        {newestFirst(p.receipts).map((r) => (
          <li key={r.path}>
            <button type="button" class="rz-vl-bon" onClick={() => p.onOpen(r.path)}>
              <span class="rz-vl-datum">{shortDate(r.date)}</span>
              <span class="rz-vl-name">{r.chain}</span>
              <span class="rz-vl-wert">{formatEuro(r.totalCents / 100, locale())}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
