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
  const field = (
    label: string,
    value: string,
    set: (v: string) => Receipt,
    o: { mode?: "decimal"; list?: string; bad?: boolean; kind?: "text" | "date" | "time"; clear?: string } = {},
  ) => {
    const kind = o.kind ?? "text";
    // A picker that is half typed hands over "" with `badInput`: the old value stays (the effect below does not write over it) and the field is marked.
    const take = (el: HTMLInputElement) => {
      if (kind !== "text") {
        setHalf((h) => ({ ...h, [kind]: el.validity.badInput }));
        if (el.validity.badInput) return;
      }
      p.onChange(set(el.value));
    };
    return (
      <div class={`rz-bon-zelle-reihe${o.clear ? " rz-bon-zeit" : ""}`}>
        <label class="rz-feld rz-bon-zelle">
          <span class="rz-feld-name">{label}</span>
          <input
            type={kind}
            inputMode={o.mode}
            list={o.list}
            class={o.bad ? "rz-bon-falsch" : undefined}
            defaultValue={value}
            ref={(el) => {
              // The value follows the receipt (a controlled field), except while a picker is half typed.
              if (el && kind !== "text" && el.value !== value && !el.validity.badInput) el.value = value;
            }}
            min={kind === "date" ? "2000-01-01" : undefined}
            max={kind === "date" ? addDays(today, 1) : undefined}
            onInput={(e) => take(e.currentTarget)}
            onChange={(e) => kind !== "text" && take(e.currentTarget)}
          />
        </label>
        {o.clear && value !== "" && (
          <button
            type="button"
            class="rz-symbol rz-bon-leeren"
            aria-label={o.clear}
            title={o.clear}
            onClick={() => {
              setHalf((h) => ({ ...h, time: false }));
              p.onChange(set(""));
            }}
          >
            <Icon n="x" large={16} />
          </button>
        )}
      </div>
    );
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
          {field(tr("receiptsChain"), r.chain, (v) => ({ ...r, chain: v }), { list: "rz-bon-laeden" })}
          {field(tr("receiptsDate"), validDate(r.date) ? r.date : "", (v) => ({ ...r, date: pickedDate(v) }), {
            bad: dateProblem(r.date, today) !== undefined || half.date,
            kind: "date",
          })}
          {field(
            tr("receiptsTime"),
            r.time && validTime(r.time) ? r.time : "",
            (v) => ({ ...r, time: pickedTime(v) }),
            {
              bad: (!!r.time && !validTime(r.time)) || half.time,
              kind: "time",
              clear: tr("receiptsTimeClear"),
            },
          )}
          {field(
            tr("receiptsTotal"),
            formatCents(r.totalCents, sep),
            (v) => {
              const c = moneyCell(v);
              return typeof c === "number" ? { ...r, totalCents: c } : r;
            },
            { mode: "decimal" },
          )}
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
