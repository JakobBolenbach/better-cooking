// Writing the price book rows of a receipt into the Stores note (ADR 0014 "Price book feed", part 6), in one pure step on the note's text:
//  - the rows whose link resolves to THIS receipt note are always replaced by its new result (a corrected review updates them, and drops the rows of
//    lines that no longer qualify), whatever their date;
//  - a row of another marked receipt note, same chain, same item key and same amount in the base unit, is replaced only by a row with a LATER Seen
//    date; an older receipt never replaces a newer row (and then writes no row of its own for that key), and a row of another amount is not touched;
//  - every other row, hand rows with the word `receipt` or `Kassenbon` and rows with a link that resolves to no marked receipt included, is never changed.
// The Store cell is the first eligible stop of the chain (`eligibleStop`); without one nothing is written. Which notes are marked receipts is
// decided by the caller (`owner`), since that needs a read of the notes. Pure, no Obsidian. Tested in tests/receiptFeedWrite.test.ts.
import { parseDateInput } from "./dates";
import { amountKey, eligibleStop, receiptChainId, type FeedRow } from "./receiptFeed";
import { keyerOf } from "./chainKeys";
import type { NoteLang } from "./noteFormat";
import { applyStoresEdit } from "./storesEdit";
import type { PriceFields } from "./storesCells";
import { detectNoteLang, linesOf, parseStoresNote, type PriceEntry } from "./storesNote";
import { cleanStoreName } from "./shopping";

export interface FeedRequest {
  /** The link text written after `receipt` (it resolves to the receipt note being fed). */
  note: string;
  /** The vault path of that note. */
  notePath: string;
  /** The receipt's chain as the note says it. */
  chain: string;
  /** The receipt date, YYYY-MM-DD: the Seen cell. */
  date: string;
  rows: readonly FeedRow[];
  /** The path of the marked receipt note a link target of a Source cell resolves to; undefined when it resolves to none (a hand row). */
  owner: (target: string) => string | undefined;
}

/** What a feed did, for the message after Save. `noStop`: no eligible stop, nothing was written. */
export interface FeedSummary {
  added: number;
  updated: number;
  removed: number;
  /** Rows not written because a newer row of another receipt holds the same item and amount. */
  skipped: number;
  noStop?: true;
}

export const EMPTY_FEED: FeedSummary = { added: 0, updated: 0, removed: 0, skipped: 0 };

const seenOf = (e: PriceEntry): string => parseDateInput(e.fields.seen) ?? "";

/** The lowest price per key: two lines of one receipt with the same item and pack are one row. */
function distinct(rows: readonly FeedRow[], amountOf: (r: FeedRow) => string): Map<string, FeedRow> {
  const out = new Map<string, FeedRow>();
  for (const r of rows) {
    const key = amountKey(amountOf(r), r.item);
    if (key && (out.get(key)?.cents ?? Infinity) > r.cents) out.set(key, r);
  }
  return out;
}

const fieldsOf = (r: FeedRow, o: { store: string; amount: string; date: string; note: string }): PriceFields => ({
  store: o.store,
  item: r.item,
  brand: "",
  price: (r.cents / 100).toFixed(2),
  amount: o.amount,
  from: "",
  until: "",
  seen: o.date,
  source: "receipt",
  note: o.note,
  appOnly: false,
});

/**
 * The rows that are a receipt's: those whose Source is `receipt [[note]]` and whose link resolves to a marked receipt note (`req.owner`). `mine` link to the
 * receipt being fed; `others` link to another receipt and are rows of the receipt's chain (the Store cell is read as that chain). All other rows are hand rows.
 */
function ownedRows(text: string, entries: PriceEntry[], req: FeedRequest) {
  const chain = receiptChainId(req.chain);
  const keyer = keyerOf(text);
  const mine = new Set<PriceEntry>();
  const others = new Set<PriceEntry>();
  for (const e of entries) {
    const path = e.fields.source === "receipt" && e.fields.note ? req.owner(e.fields.note) : undefined;
    if (path === req.notePath) mine.add(e);
    else if (path && keyer.refOf(cleanStoreName(e.fields.store))?.id === chain) others.add(e);
  }
  return { mine, others };
}

/** One change to a row that is already in the note, with its place in the table (they are applied from the last to the first, so the others keep their place). */
interface Op {
  at: number;
  run: () => void;
}

/** The text after the feed and what was done; the same text when nothing was written. */
export function feedStoresNote(text: string, req: FeedRequest, lang: NoteLang): { text: string; summary: FeedSummary } {
  const store = eligibleStop(text, req.chain);
  if (!store) return { text, summary: { ...EMPTY_FEED, noStop: true } };
  const own = detectNoteLang(linesOf(text)) ?? lang;
  const amountOf = (r: FeedRow) => (r.loose ? (own === "de" ? "je kg" : "per kg") : r.pack);
  const wanted = distinct(req.rows, amountOf);
  const entries = parseStoresNote(text).prices;
  const { mine, others } = ownedRows(text, entries, req);
  const keyOf = (e: PriceEntry) => amountKey(e.fields.amount, e.fields.item);
  // An older receipt never replaces a newer row: its key writes nothing.
  const blocked = new Set(
    [...wanted.keys()].filter((k) => [...others].some((e) => keyOf(e) === k && seenOf(e) > req.date)),
  );

  const summary = { ...EMPTY_FEED };
  let cur = text;
  const apply = (edit: Parameters<typeof applyStoresEdit>[1]): boolean => {
    const next = applyStoresEdit(cur, edit, own, (t) => t === req.note);
    const changed = next !== cur;
    cur = next;
    return changed;
  };
  const remove = (e: PriceEntry) => void (apply({ kind: "removePrice", raw: e.raw, nth: e.nth }) && summary.removed++);
  const fresh = (row: FeedRow, note: string) => fieldsOf(row, { store, amount: amountOf(row), date: req.date, note });

  const ops: Op[] = [];
  const done = new Set<string>();
  entries.forEach((e, at) => {
    const key = keyOf(e);
    if (mine.has(e)) {
      const row = key && !done.has(key) ? wanted.get(key) : undefined;
      if (key && row) done.add(key);
      ops.push({
        at,
        run: () =>
          row
            ? void (
                apply({ kind: "editPrice", raw: e.raw, nth: e.nth, fields: fresh(row, e.fields.note ?? req.note) }) &&
                summary.updated++
              )
            : remove(e),
      });
    } else if (key && wanted.has(key) && !blocked.has(key) && others.has(e) && seenOf(e) < req.date) {
      ops.push({ at, run: () => remove(e) });
    }
  });
  for (const op of ops.sort((a, b) => b.at - a.at)) op.run();
  for (const [key, row] of wanted) {
    if (blocked.has(key)) summary.skipped++;
    else if (!done.has(key) && apply({ kind: "addPrice", fields: fresh(row, req.note) })) summary.added++;
  }
  return { text: cur, summary };
}
