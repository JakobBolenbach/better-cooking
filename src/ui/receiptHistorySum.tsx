// The body of the page "Purchase history" (src/ui/receiptHistoryPage.tsx): the empty state, and the year with its switch, total, charts, deposit and list. View only, no Obsidian.
import { tr } from "../i18n";
import { type HistoryNotes, type YearSummary } from "../receiptHistory";
import type { HistoryItem } from "../receiptItems";
import { Icon } from "./icons";
import { PurchaseList } from "./receiptHistoryList";
import { ItemList } from "./receiptItemList";
import { Bars, euro, type BarRow } from "./receiptHistoryParts";
import { AISLE_LABEL } from "./shoppingAisles";
import { Stepper } from "./stepper";

/** The empty state of the shared pattern. Its button is the one under the intro (the page's only primary), so it has none of its own. */
export function HistoryEmpty() {
  return (
    <div class="rz-leer">
      <span class="rz-leer-icon">
        <Icon n="bon" large={32} />
      </span>
      <p class="rz-leer-titel">{tr("receiptHistoryEmptyTitle")}</p>
      <p>{tr("receiptHistoryEmpty")}</p>
    </div>
  );
}

const countNote = (n: number) => (n === 1 ? tr("receiptHistoryCountOne") : tr("receiptHistoryCount", { count: n }));

/** The year back and forward; the years are the ones with a receipt, latest first. Not shown for a single year. */
function YearSwitch(p: { years: readonly number[]; year: number; onPick: (year: number) => void }) {
  if (p.years.length < 2) return null;
  const i = p.years.indexOf(p.year);
  const older = p.years[i + 1];
  const newer = i > 0 ? p.years[i - 1] : undefined;
  return (
    <Stepper
      value={String(p.year)}
      prevLabel={older === undefined ? tr("receiptHistoryPrevYearNone") : tr("receiptHistoryPrevYear", { year: older })}
      nextLabel={newer === undefined ? tr("receiptHistoryNextYearNone") : tr("receiptHistoryNextYear", { year: newer })}
      prevOff={older === undefined}
      nextOff={newer === undefined}
      onPrev={() => older !== undefined && p.onPick(older)}
      onNext={() => newer !== undefined && p.onPick(newer)}
    />
  );
}

export function HistorySum(p: {
  notes: HistoryNotes;
  sum: YearSummary;
  years: readonly number[];
  onPick: (year: number) => void;
  tables: boolean;
  progress?: { read: number; of: number };
  lang: string;
  now: Date;
  onOpen: (path: string) => void;
  /** The items of all years (undefined until the tables are read once; a re-read keeps the last ones) and the opener of one by its key. */
  items?: readonly HistoryItem[];
  query: string;
  onQuery: (q: string) => void;
  onItem: (key: string) => void;
}) {
  const { sum, lang } = p;
  const monthName = (i: number) => new Intl.DateTimeFormat(lang, { month: "long" }).format(new Date(2026, i, 1));
  // Only the running month is in the accent colour; in another year no bar is.
  const monthNow = sum.year === p.now.getFullYear() ? p.now.getMonth() : -1;
  const months: BarRow[] = sum.months.flatMap((m, i) =>
    m.count
      ? [{ key: `m${i}`, label: monthName(i), cents: m.cents, note: countNote(m.count), current: i === monthNow }]
      : [],
  );
  const chains: BarRow[] = sum.chains.map((c) => ({
    key: c.chain,
    label: c.chain,
    cents: c.cents,
    note: countNote(c.count),
  }));
  const categories: BarRow[] = (sum.categories ?? []).map((c) => ({
    key: c.aisle,
    label: tr(AISLE_LABEL[c.aisle]),
    cents: c.cents,
  }));
  return (
    <>
      <YearSwitch years={p.years} year={sum.year} onPick={p.onPick} />
      <p class="rz-vl-summe" role="status">
        <span class="rz-feld-name">{tr("receiptHistoryTotal", { year: sum.year })}</span>
        <strong>{euro(sum.totalCents, lang)}</strong>
        <span class="rz-leise">{countNote(sum.count)}</span>
      </p>
      <Bars rows={months} lang={lang} title={tr("receiptHistoryByMonth")} />
      <Bars rows={chains} lang={lang} title={tr("receiptHistoryByChain")} />
      {p.tables ? (
        <>
          <Bars rows={categories} lang={lang} title={tr("receiptHistoryByCategory")} />
          <p class="rz-vl-pfand">
            <span>{tr("receiptHistoryDeposit")}</span>
            <span class="rz-vl-wert">{euro(sum.depositCents, lang)}</span>
          </p>
          <p class="rz-vl-fuss">{tr("receiptHistoryDepositHint")}</p>
        </>
      ) : (
        <p class="rz-leise">
          {p.progress
            ? tr("receiptHistoryReading", { read: p.progress.read, of: p.progress.of })
            : tr("receiptsReading")}
        </p>
      )}
      <PurchaseList receipts={p.notes.receipts} year={sum.year} onOpen={p.onOpen} />
      {p.items && (
        <ItemList items={p.items} year={sum.year} lang={lang} query={p.query} onQuery={p.onQuery} onOpen={p.onItem} />
      )}
    </>
  );
}
