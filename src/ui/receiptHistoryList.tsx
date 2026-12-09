// The list "Purchases" of the page "Purchase history" (src/ui/receiptHistoryPage.tsx): the receipts of the chosen year, newest first;
// a tap opens the note. View only, no Obsidian.
import { useMemo } from "preact/hooks";
import { locale, tr } from "../i18n";
import { shortDate } from "../mealPlan";
import { purchasesOf, type HistoryReceipt } from "../receiptHistory";
import { euro } from "./receiptHistoryParts";

export function PurchaseList(p: { receipts: readonly HistoryReceipt[]; year: number; onOpen: (path: string) => void }) {
  const rows = useMemo(() => purchasesOf(p.receipts, p.year), [p.receipts, p.year]);
  // Two purchases of one store on one day are told apart by the time.
  const crowded = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(`${r.date}\n${r.chain}`, (seen.get(`${r.date}\n${r.chain}`) ?? 0) + 1);
    return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
  }, [rows]);
  return (
    <section class="rz-vl-gruppe" aria-label={tr("receiptHistoryList")}>
      <h2 class="rz-vl-titel">{tr("receiptHistoryList")}</h2>
      <ul class="rz-vl-liste">
        {rows.map((r) => {
          const amount = euro(r.totalCents, locale());
          const time = r.time && crowded.has(`${r.date}\n${r.chain}`) ? r.time : "";
          return (
            <li key={r.path}>
              <button
                type="button"
                class="rz-vl-bon"
                aria-label={tr("receiptHistoryRow", {
                  date: shortDate(r.date) + (time ? ` ${time}` : ""),
                  chain: r.chain,
                  amount,
                })}
                onClick={() => p.onOpen(r.path)}
              >
                <span class="rz-vl-datum">{shortDate(r.date)}</span>
                <span class="rz-vl-name">
                  {r.chain}
                  {time && <span class="rz-leise"> {time}</span>}
                </span>
                <span class="rz-vl-wert">{amount}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
