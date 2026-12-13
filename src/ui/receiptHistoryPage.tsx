// The page "Purchase history" (ADR 0014 "History view"): what was spent in a year, per month, per store and per category, deposit on its own, EUR only.
// Read only; computed on demand from the receipt notes (src/receiptHistory.ts), month and store at once and the categories when the tables are read.
// Reached from a chip on the shopping list, a button in the settings, the saved step of the page "Receipts" and a command. Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { locale, tr } from "../i18n";
import { defaultYear, summarize, yearsOf, type HistoryNotes } from "../receiptHistory";
import { itemsOf } from "../receiptItems";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { DropOverlay, useDrop } from "./receiptDropArea";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { Notices } from "./receiptHistoryParts";
import { HistoryEmpty, HistorySum } from "./receiptHistorySum";
import { useItemBack, useItemFocus } from "./receiptItemNav";
import { ItemView } from "./receiptItemView";
import type { ReceiptHistoryApi } from "./receiptHistoryUi";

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
  onImport?: (files?: PickedFile[]) => void;
  /** A quiet line under "Add a receipt" when a run of receipts goes on or waits for the user (#601); unset: none. */
  receiptsHint?: string;
  /** Desktop only: a receipt file dropped on this page opens the import with it (the same `drop` as of the import step). */
  drop?: ReceiptsApi["drop"];
  /** Esc in the view of an item goes back to the history; the page tells the App how. */
  registerBack?: (back: (() => void) | null) => void;
  /** The year to start on (the preview only). */ startYear?: number;
  /** The item to open at once (the preview only), by its key. */ startItem?: string;
}) {
  const { notes, tables, progress } = useHistory(p.api);
  const [dropMessage, setDropMessage] = useState("");
  const { onImport } = p;
  const drop = useDrop(onImport ? p.drop : undefined, false, (fs) => onImport?.(fs), setDropMessage);
  // A message of an earlier drop goes with the next drag.
  useEffect(() => {
    if (drop.over) setDropMessage("");
  }, [drop.over]);
  const lang = locale();
  const [openKey, setOpenKey] = useState<string | undefined>(p.startItem);
  // The items of all years, read from the tables; none before they are in.
  const items = useMemo(() => (notes && tables ? itemsOf(notes.receipts) : []), [notes, tables]);
  const item = openKey === undefined ? undefined : items.find((i) => i.key === openKey);
  useItemBack(item !== undefined, () => setOpenKey(undefined), p.registerBack);
  useItemFocus(drop.ref, openKey);
  const years = useMemo(() => (notes ? yearsOf(notes.receipts) : []), [notes]);
  const [picked, setPicked] = useState<number | undefined>(p.startYear);
  // A year picked and gone after a reload (its receipts deleted or moved) is dropped.
  const year = picked !== undefined && years.includes(picked) ? picked : defaultYear(years, new Date().getFullYear());
  const sum = useMemo(() => (notes && year !== undefined ? summarize(notes.receipts, year) : undefined), [notes, year]);
  // The primary action: right under the intro, so it is there at once and does not move while the notes are read.
  const add = p.onImport && (
    <div>
      <button type="button" class="rz-knopf rz-knopf-haupt" onClick={() => onImport?.()}>
        {tr("receiptHistoryImport")}
      </button>
      {p.receiptsHint && (
        <p class="rz-leise" role="status">
          {p.receiptsHint}
        </p>
      )}
    </div>
  );
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-bon-seite rz-bon-ziel" ref={drop.ref} {...drop.handlers}>
      {drop.over && <DropOverlay />}
      {item ? (
        <ItemView
          item={item}
          lang={lang}
          onBack={() => setOpenKey(undefined)}
          backLabel={tr("pageReceiptHistory")}
          onOpen={p.api.openNote}
        />
      ) : (
        <>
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
          {notes && notes.receipts.length === 0 && <HistoryEmpty />}
          {notes && sum && (
            <HistorySum
              notes={notes}
              sum={sum}
              years={years}
              onPick={setPicked}
              tables={tables}
              progress={progress}
              lang={lang}
              now={new Date()}
              onOpen={p.api.openNote}
              items={items}
              onItem={setOpenKey}
            />
          )}
          {notes && <Notices notes={notes} onOpen={p.api.openNote} />}
        </>
      )}
    </div>
  );
}
