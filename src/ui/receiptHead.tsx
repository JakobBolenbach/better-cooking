// The head of the review (issue #514): one line "REWE · 4 Dec 2026 · 12:34 · €9.35" with a button that opens the four fields (store, date, time, total). The
// fields start open when the store, the date or the time is missing or does not read; the status band says which. Part of the UI from src/ui/receiptReview.tsx.
import { useState } from "preact/hooks";
import { dateProblem, pickedDate, pickedTime } from "../receipts/dateForms";
import { addDays } from "../dates";
import { todayIso } from "../parse";
import { decimalSeparator, formatDate, locale, tr } from "../i18n";
import { headStartsOpen, moneyCell } from "../receiptEdit";
import { safeChain, validDate, validTime } from "../receiptNote";
import { formatCents } from "../receipts/amounts";
import { COMMON_CHAINS } from "../receipts/chainNames";
import type { Receipt } from "../receipts/types";
import { formatEuro } from "../storesView";
import { Icon } from "./icons";
import { FoldBody, useFold } from "./receiptFold";
import { HeadField } from "./receiptHeadField";

/** The head as it reads: store, date, time and total; what is missing is said in its place. */
export function headSummary(r: Receipt): string[] {
  return [
    safeChain(r.chain) || tr("receiptsHeadNoChain"),
    validDate(r.date) ? formatDate(r.date) : tr("receiptsHeadNoDate"),
    ...(r.time && validTime(r.time) ? [r.time] : []),
    formatEuro(r.totalCents / 100, locale()),
  ];
}

export function Header(p: { r: Receipt; onChange: (r: Receipt) => void }) {
  const { r } = p;
  const sep = decimalSeparator() as "," | ".";
  const fold = useFold(headStartsOpen(r));
  // Whether a date or time picker is half typed (a segment emptied in Chrome): that is no "no time".
  const [half, setHalf] = useState({ date: false, time: false });
  const today = todayIso();
  // A picker that is half typed hands over "" with `validity.badInput`: the old value stays and the field is marked.
  const edit = (kind: "date" | "time", set: (v: string) => Receipt) => (v: string, bad: boolean) => {
    setHalf((h) => ({ ...h, [kind]: bad }));
    if (!bad) p.onChange(set(v));
  };
  return (
    <section class="rz-bon-kopfzeile">
      <div class="rz-bon-kopfzeile-zeile">
        <p class="rz-bon-kopfzeile-text">{headSummary(r).join(" · ")}</p>
        <button
          type="button"
          class="rz-symbol"
          ref={fold.button}
          aria-label={tr("receiptsEditHead")}
          aria-expanded={fold.open}
          aria-controls={fold.id}
          onClick={fold.toggle}
        >
          <Icon n="stift" large={18} />
        </button>
      </div>
      <FoldBody fold={fold}>
        <div class="rz-bon-felder rz-bon-kopffelder">
          <HeadField
            label={tr("receiptsChain")}
            value={r.chain}
            list="rz-bon-laeden"
            onEdit={(v) => p.onChange({ ...r, chain: v })}
          />
          <HeadField
            label={tr("receiptsDate")}
            value={validDate(r.date) ? r.date : ""}
            kind="date"
            min="2000-01-01"
            max={addDays(today, 1)}
            bad={dateProblem(r.date, today) !== undefined || half.date}
            onEdit={edit("date", (v) => ({ ...r, date: pickedDate(v) }))}
          />
          <HeadField
            label={tr("receiptsTime")}
            value={r.time && validTime(r.time) ? r.time : ""}
            kind="time"
            clear={tr("receiptsTimeClear")}
            cleared={tr("receiptsTimeCleared")}
            bad={(!!r.time && !validTime(r.time)) || half.time}
            onEdit={edit("time", (v) => ({ ...r, time: pickedTime(v) }))}
          />
          <HeadField
            label={tr("receiptsTotal")}
            value={formatCents(r.totalCents, sep)}
            mode="decimal"
            onEdit={(v) => {
              const c = moneyCell(v);
              if (typeof c === "number") p.onChange({ ...r, totalCents: c });
            }}
          />
          <datalist id="rz-bon-laeden">
            {COMMON_CHAINS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </FoldBody>
    </section>
  );
}
