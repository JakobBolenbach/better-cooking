// Back and focus of the view of one item inside the page "Purchase history" (ADR 0014 "History view", part 10). No Obsidian.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { RefObject } from "preact";
import type { HistoryNotes } from "../receiptHistory";
import { itemsOf, type HistoryItem } from "../receiptItems";

/** While an item is open, Esc and the back of the host go back to the history, not off the page: the page tells the App how (the layer of the review of a receipt). */
export function useItemBack(open: boolean, close: () => void, register?: (back: (() => void) | null) => void): void {
  const latest = useRef({ close, register });
  latest.current = { close, register };
  useEffect(() => {
    if (!open) return;
    latest.current.register?.(() => latest.current.close());
    return () => latest.current.register?.(null);
  }, [open]);
}

/** The focus follows the view: the title of an opened item, and the row of the item again when it is closed (a keyboard user does not start over). */
export function useItemFocus(root: RefObject<HTMLElement>, key: string | undefined): void {
  const last = useRef<string | undefined>(undefined);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      last.current = key;
      return;
    }
    const el = root.current;
    if (key !== undefined) el?.querySelector<HTMLElement>(".rz-ek-titel")?.focus();
    else if (last.current !== undefined) {
      // The row again; when it is not in the list any more (the item vanished after a read), the search field.
      const row = [...(el?.querySelectorAll<HTMLElement>("[data-item]") ?? [])].find(
        (b) => b.dataset.item === last.current,
      );
      (row ?? el?.querySelector<HTMLElement>("[data-item-search]"))?.focus();
    }
    last.current = key;
  }, [key]);
}

/** What the item part of the page keeps: the items of the notes, the item that is open, and the search. */
export interface HistoryItems {
  /** The items of the last read that had the tables; undefined before the first one. A re-read keeps showing them. */
  items?: HistoryItem[];
  /** The open item, when it is still there. */
  item?: HistoryItem;
  open: (key: string) => void;
  close: () => void;
  query: string;
  setQuery: (q: string) => void;
}

/** The item part of the page "Purchase history": items, the open item with Back, Esc and focus, and the search (kept while the item is open). */
export function useHistoryItems(o: {
  notes: HistoryNotes | null;
  tables: boolean;
  root: RefObject<HTMLElement>;
  registerBack?: (back: (() => void) | null) => void;
  /** The item to open at once (the preview). */
  start?: string;
}): HistoryItems {
  const [openKey, setOpenKey] = useState<string | undefined>(o.start);
  const [query, setQuery] = useState("");
  const read = useMemo(() => (o.notes && o.tables ? itemsOf(o.notes.receipts) : undefined), [o.notes, o.tables]);
  // While the notes are read again (a receipt was saved, a sync) the page shows the last items that were read in full, so an open item and the search stay.
  const kept = useRef<HistoryItem[] | undefined>(undefined);
  if (read) kept.current = read;
  const items = read ?? kept.current;
  const item = openKey === undefined ? undefined : items?.find((i) => i.key === openKey);
  // After a full read an item that is gone (its receipt deleted) closes.
  useEffect(() => {
    if (read && openKey !== undefined && !read.some((i) => i.key === openKey)) setOpenKey(undefined);
  }, [read, openKey]);
  const close = () => setOpenKey(undefined);
  useItemBack(item !== undefined, close, o.registerBack);
  useItemFocus(o.root, openKey);
  return { items, item, open: setOpenKey, close, query, setQuery };
}
