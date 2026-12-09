// The page "Purchase history" (ADR 0014 "History view"): what was spent in a year, per month, per store and per category, deposit on its own, EUR only.
// Read only; computed on demand from the receipt notes (src/receiptHistory.ts), month and store at once and the categories when the tables are read.
// Reached from a chip on the shopping list, a button in the settings, the saved step of the page "Receipts" and a command. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { locale, tr } from "../i18n";
import { summarize, yearsOf, type HistoryNotes } from "../receiptHistory";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { DropOverlay, useDrop } from "./receiptDropArea";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { PurchaseList } from "./receiptHistoryList";
import { Bars, Notices, YearSwitch, euro, type BarRow } from "./receiptHistoryParts";
import type { ReceiptHistoryApi } from "./receiptHistoryUi";
import { AISLE_LABEL } from "./shoppingAisles";

/** The notes read so far, whether their tables are in, and how far the reading is. */
interface Loaded {
  notes: HistoryNotes | null;
  tables: boolean;
  progress?: { read: number; of: number };
}

/** Reads the notes in two steps and again after a change (a burst of changes is one read). */
function useHistory(api: ReceiptHistoryApi): Loaded {
  const [state, setState] = useState<Loaded>({ notes: null, tables: false });
  const round = useRef(0);
  // The view builds its props on every render, so the API object is new each time; the effect must not start over for that.
  const apiRef = useRef(api);
  apiRef.current = api;
  useEffect(() => {
    let timer: number | undefined;
    const run = async () => {
      const mine = ++round.current;
      const live = () => mine === round.current;
      const progress = (read: number, of: number) => live() && setState((s) => ({ ...s, progress: { read, of } }));
      // A pass that is not wanted any more (a newer one started, or the page closed) stops reading; it gives undefined.
      const heads = await apiRef.current.heads(progress, live);
      if (!heads || !live()) return;
      setState({ notes: heads, tables: false });
      const full = await apiRef.current.bodies(progress, live);
      if (full && live()) setState({ notes: full, tables: true });
    };
    void run();
    const stop = apiRef.current.onChange(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), 400);
    });
    return () => {
      round.current += 1;
      window.clearTimeout(timer);
      stop();
    };
  }, []);
  return state;
}

export function ReceiptHistoryPage(p: {
  api: ReceiptHistoryApi;
  onBack: () => void;
  /** Name of the page Back leads to. */
  backLabel?: string;
  /** Opens the page "Receipts": the button "Add a receipt". */
  onImport?: (file?: PickedFile) => void;
  /** Desktop only: a receipt file dropped on this page opens the import with it (the same `drop` as of the import step). */
  drop?: ReceiptsApi["drop"];
  /** The year to start on (the preview only). */ startYear?: number;
}) {
  const { notes, tables, progress } = useHistory(p.api);
  const [dropMessage, setDropMessage] = useState("");
  const { onImport } = p;
  const drop = useDrop(onImport ? p.drop : undefined, false, (f) => onImport?.(f), setDropMessage);
  // A message of an earlier drop goes with the next drag.
  useEffect(() => {
    if (drop.over) setDropMessage("");
  }, [drop.over]);
  const lang = locale();
  const years = useMemo(() => (notes ? yearsOf(notes.receipts) : []), [notes]);
  const [picked, setPicked] = useState<number | undefined>(p.startYear);
  const year = picked !== undefined && years.includes(picked) ? picked : years[0];
  const sum = useMemo(() => (notes && year !== undefined ? summarize(notes.receipts, year) : undefined), [notes, year]);
  const monthName = (i: number) => new Intl.DateTimeFormat(lang, { month: "long" }).format(new Date(2026, i, 1));
  const countNote = (n: number) => (n === 1 ? tr("receiptHistoryCountOne") : tr("receiptHistoryCount", { count: n }));
  // Only the running month is in the accent colour; in an earlier year no bar is.
  const now = new Date();
  const monthNow = sum && sum.year === now.getFullYear() ? now.getMonth() : -1;
  const months: BarRow[] = (sum?.months ?? []).flatMap((m, i) =>
    m.count
      ? [{ key: `m${i}`, label: monthName(i), cents: m.cents, note: countNote(m.count), current: i === monthNow }]
      : [],
  );
  const chains: BarRow[] = (sum?.chains ?? []).map((c) => ({
    key: c.chain,
    label: c.chain,
    cents: c.cents,
    note: countNote(c.count),
  }));
  const categories: BarRow[] = (sum?.categories ?? []).map((c) => ({
    key: c.aisle,
    label: tr(AISLE_LABEL[c.aisle]),
    cents: c.cents,
  }));
  // The primary action: right under the intro, so it is there at once and does not move while the notes are read.
  const add = p.onImport && (
    <div>
      <button type="button" class="rz-knopf rz-knopf-haupt" onClick={() => onImport?.()}>
        {tr("receiptHistoryImport")}
      </button>
    </div>
  );
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-bon-seite rz-bon-ziel" ref={drop.ref} {...drop.handlers}>
      {drop.over && <DropOverlay />}
      <PageTitle title={tr("pageReceiptHistory")} onBack={p.onBack} backAlways backLabel={p.backLabel} />
      {dropMessage && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {dropMessage}
        </p>
      )}
      <p class="rz-ue-info">{tr("receiptHistoryIntro")}</p>
      {add}
      {!notes && (
        <p class="rz-leise" role="status">
          {progress ? tr("receiptHistoryReading", { read: progress.read, of: progress.of }) : tr("receiptsReading")}
        </p>
      )}
      {notes && notes.receipts.length === 0 && (
        // The empty state of the shared pattern; its button is the one under the intro, so there is only one primary and it stays in place.
        <div class="rz-leer">
          <span class="rz-leer-icon">
            <Icon n="bon" large={32} />
          </span>
          <p class="rz-leer-titel">{tr("receiptHistoryEmptyTitle")}</p>
          <p>{tr("receiptHistoryEmpty")}</p>
        </div>
      )}
      {sum && (
        <>
          <YearSwitch years={years} year={sum.year} onPick={setPicked} />
          <p class="rz-vl-summe" role="status">
            <span class="rz-feld-name">{tr("receiptHistoryTotal", { year: sum.year })}</span>
            <strong>{euro(sum.totalCents, lang)}</strong>
            <span class="rz-leise">{countNote(sum.count)}</span>
          </p>
          <Bars rows={months} lang={lang} title={tr("receiptHistoryByMonth")} />
          <Bars rows={chains} lang={lang} title={tr("receiptHistoryByChain")} />
          {tables ? (
            <>
              <Bars rows={categories} lang={lang} title={tr("receiptHistoryByCategory")} />
              <p class="rz-vl-pfand">
                <span>{tr("receiptHistoryDeposit")}</span>
                <span class="rz-vl-wert">{euro(sum.depositCents, lang)}</span>
              </p>
              <p class="rz-vl-fuss">{tr("receiptHistoryDepositHint")}</p>
            </>
          ) : (
            <p class="rz-leise" role="status">
              {progress ? tr("receiptHistoryReading", { read: progress.read, of: progress.of }) : tr("receiptsReading")}
            </p>
          )}
          <PurchaseList receipts={notes?.receipts ?? []} year={sum.year} onOpen={p.api.openNote} />
        </>
      )}
      {notes && <Notices notes={notes} onOpen={p.api.openNote} />}
    </div>
  );
}
