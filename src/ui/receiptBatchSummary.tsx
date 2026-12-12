// The end of a run of several receipts (issue #551): how many were saved, skipped and not readable, one line per receipt (a saved one opens its note), and the
// way to the next import and to the purchase history. Part of src/ui/receiptBatch.tsx.
import { useEffect, useRef } from "preact/hooks";
import { locale, tr } from "../i18n";
import { shortDate } from "../mealPlan";
import { BATCH_MAX, countResults, type BatchResult } from "../receiptBatch";
import { formatEuro } from "../storesView";
import { Icon } from "./icons";

export function BatchSummary(p: {
  results: BatchResult[];
  /** The files the cap of a run left out. */
  rest: { name: string }[];
  onOpenNote: (path: string) => void;
  onAnother: () => void;
  /** Opens the purchase history; unset: no button. */
  onHistory?: () => void;
}) {
  const n = countResults(p.results);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div class="rz-bon-folge-ende">
      <h2 class="rz-bon-folge-titel" tabIndex={-1} ref={title}>
        {tr("receiptsBatchTitle")}
      </h2>
      <p class={n.saved > 0 ? "rz-hinweis rz-hinweis-ok" : "rz-hinweis"} role="status">
        {n.saved > 0 && <Icon n="haken" large={16} />}
        {[
          tr("receiptsBatchSaved", { count: n.saved }),
          tr("receiptsBatchSkipped", { count: n.skipped }),
          tr("receiptsBatchUnreadable", { count: n.unreadable }),
        ].join(" · ")}
      </p>
      <ul class="rz-bon-folge-liste">
        {p.results.map((r, i) => (
          <li key={i} class={r.verdict === "unreadable" ? "rz-bon-folge-fehler" : undefined}>
            {r.verdict === "saved" ? (
              <>
                <span>
                  {tr("receiptsBatchEntry", {
                    name: r.name,
                    chain: r.saved.chain,
                    date: shortDate(r.saved.date),
                    amount: formatEuro(r.saved.totalCents / 100, locale()),
                  })}
                </span>
                <button type="button" class="rz-knopf" onClick={() => p.onOpenNote(r.saved.path)}>
                  {tr("receiptsOpenNote")}
                </button>
              </>
            ) : (
              <span>
                {r.name}
                <span class="rz-leise">{`: ${r.message ?? tr("receiptsBatchSkippedOne")}`}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {p.rest.length > 0 && (
        <p class="rz-leise">
          {tr("receiptsBatchLeft", {
            max: BATCH_MAX,
            count: p.rest.length,
            names: p.rest.map((f) => f.name).join(", "),
          })}
        </p>
      )}
      <div class="rz-bon-wahl">
        <button type="button" class="rz-knopf rz-knopf-haupt" onClick={p.onAnother}>
          {tr("receiptsAnother")}
        </button>
        {p.onHistory && (
          <button type="button" class="rz-knopf" onClick={p.onHistory}>
            <Icon n="verlauf" large={16} />
            {tr("pageReceiptHistory")}
          </button>
        )}
      </div>
    </div>
  );
}
