// The history of the receipts (ADR 0014 "History view", first version): spend per month, per chain and per category (the aisles of the shopping list),
// deposit on its own, one year at a time, EUR only. Pure, no Obsidian: the notes come in as the entries the index reads (src/receiptIndex.ts), the page
// is src/ui/receiptHistoryPage.tsx. Month and chain come from the front matter alone (`total`); the categories come from the table.
// Tested in tests/receiptHistory.test.ts.
import { AISLES, aisleOf, type AisleId } from "./aisles";
import { readMoney, validDate, validTime } from "./receiptNote";
import type { ReceiptEntry } from "./receiptIndex";
import { depositSum, linesSum } from "./receipts/sumCheck";
import type { ReceiptLine } from "./receipts/types";

/** A note that counts as one purchase of the history. */
export interface HistoryReceipt {
  path: string;
  chain: string;
  /** YYYY-MM-DD. */
  date: string;
  /** HH:MM, when the note has one. */
  time?: string;
  /** What was paid, from the front matter (the deposit is part of it). */
  totalCents: number;
  /** The deposit of the front matter, cents. */
  depositCents: number;
  /** The table, when the note was read from its text. */
  lines?: ReceiptLine[];
}

/** What was read, and what was left out and why: nothing is dropped without a sign. */
export interface HistoryNotes {
  receipts: HistoryReceipt[];
  /** Paths of the notes with a date, total or deposit that is not a number: not counted. */
  unreadable: string[];
  /** Paths of the notes in another currency than EUR: not counted. */
  foreign: string[];
  /** A receipt that lies in a second place (same year folder, file name and dedup): counted once; these are the paths of the other copies. */
  twice: string[];
  /** Notes with the same dedup and another file name or year folder: two purchases, or a sync tool's conflict copy. Each group is counted in full. */
  possibleDoubles: string[][];
}

/** The year folder and the file name: with the dedup they tell one receipt from two (a path relative to a receipts folder differs between nested places). */
const placeKey = (path: string, dedup: string): string => {
  const parts = path.split("/");
  return `${parts.slice(-2).join("/").toLowerCase()}\n${dedup}`;
};

function receiptOf(e: ReceiptEntry): HistoryReceipt | "unreadable" | "foreign" {
  const f = e.fields;
  const total = readMoney(f.total);
  if (!validDate(f.date) || total === undefined) return "unreadable";
  if (f.currency && f.currency.toUpperCase() !== "EUR") return "foreign";
  const deposit = f.deposit ? readMoney(f.deposit) : 0;
  if (deposit === undefined) return "unreadable";
  return {
    path: e.path,
    chain: f.chain || "?",
    date: f.date,
    ...(validTime(f.time) ? { time: f.time } : {}),
    totalCents: total,
    depositCents: deposit,
    ...(e.lines ? { lines: e.lines } : {}),
  };
}

/** The purchases of the entries: unreadable and foreign notes left out (named), one receipt in two places counted once, possible doubles named. */
export function readHistory(entries: readonly ReceiptEntry[]): HistoryNotes {
  const out: HistoryNotes = { receipts: [], unreadable: [], foreign: [], twice: [], possibleDoubles: [] };
  const seen = new Map<string, HistoryReceipt>();
  for (const e of [...entries].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const r = receiptOf(e);
    if (r === "unreadable" || r === "foreign") {
      out[r].push(e.path);
      continue;
    }
    const key = e.fields.dedup ? placeKey(e.path, e.fields.dedup) : e.path;
    if (seen.has(key)) {
      out.twice.push(e.path);
      continue;
    }
    seen.set(key, r);
    out.receipts.push(r);
  }
  const groups = new Map<string, string[]>();
  for (const e of entries) {
    const d = e.fields.dedup;
    if (!d) continue;
    const r = seen.get(placeKey(e.path, d));
    if (r?.path === e.path) groups.set(d, [...(groups.get(d) ?? []), e.path]);
  }
  out.possibleDoubles = [...groups.values()].filter((g) => g.length > 1).map((g) => g.sort());
  return out;
}

/** The years that have a receipt, latest first. */
export const yearsOf = (receipts: readonly HistoryReceipt[]): number[] =>
  [...new Set(receipts.map((r) => Number(r.date.slice(0, 4))))].sort((a, b) => b - a);

/** The year the page opens on: the current one if it has receipts, else the newest one not after it (a receipt dated in the future is not the first thing to see), else the newest. */
export const defaultYear = (years: readonly number[], current: number): number | undefined =>
  years.includes(current) ? current : (years.find((y) => y < current) ?? years[0]);

/** The receipts of one year. */
export const inYear = (receipts: readonly HistoryReceipt[], year: number): HistoryReceipt[] =>
  receipts.filter((r) => Number(r.date.slice(0, 4)) === year);

/** Newest first: day, then time, then path, so the order does not change from read to read. */
export const newestFirst = (
  a: { date: string; time?: string; path: string },
  b: { date: string; time?: string; path: string },
): number => b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? "") || b.path.localeCompare(a.path);

/** The receipts of one year, newest first. */
export const purchasesOf = (receipts: readonly HistoryReceipt[], year: number): HistoryReceipt[] =>
  inYear(receipts, year).sort(newestFirst);

/** The day and store that more than one row has (two purchases of one store on one day): they are told apart by the time. The key is `date\nchain`. */
export function crowdedKeys(rows: readonly { date: string; chain: string }[]): Set<string> {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(`${r.date}\n${r.chain}`, (seen.get(`${r.date}\n${r.chain}`) ?? 0) + 1);
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
}

export interface Spend {
  cents: number;
  count: number;
}
export interface ChainSpend extends Spend {
  chain: string;
}
export interface CategorySpend {
  aisle: AisleId;
  cents: number;
}

export interface YearSummary {
  year: number;
  /** Index 0 is January. */
  months: Spend[];
  /** The most spent first. */
  chains: ChainSpend[];
  /** In the order of the walk through the store, without empty categories (a sum of 0 is empty); undefined while a table is not read. */
  categories?: CategorySpend[];
  /** The deposit, shown on its own: it is in no category. Equals the deposit lines of the tables when they are read, else the front matter's. */
  depositCents: number;
  totalCents: number;
  count: number;
}

/** The category of a line: the item it was matched to, else the printed name; a row with no item and a negative amount (a discount of no line) is "other". */
export function categoryOf(l: ReceiptLine): AisleId {
  if (!l.item && (l.totalCents ?? 0) < 0) return "other";
  return aisleOf(l.item || l.name, undefined, l.pack || undefined);
}

/**
 * The spend of one year. A category sum adds up to the total less the deposit: what the lines do not explain (a note without a table, a difference the
 * check showed) counts as "other", so the parts always add up to the whole.
 */
export function summarize(receipts: readonly HistoryReceipt[], year: number): YearSummary {
  const mine = inYear(receipts, year);
  const months: Spend[] = Array.from({ length: 12 }, () => ({ cents: 0, count: 0 }));
  const chains = new Map<string, ChainSpend>();
  const perAisle = new Map<AisleId, number>();
  let deposit = 0;
  let total = 0;
  for (const r of mine) {
    const m = months[Number(r.date.slice(5, 7)) - 1];
    m.cents += r.totalCents;
    m.count += 1;
    const c = chains.get(r.chain.toLowerCase()) ?? { chain: r.chain, cents: 0, count: 0 };
    c.cents += r.totalCents;
    c.count += 1;
    chains.set(r.chain.toLowerCase(), c);
    total += r.totalCents;
    // A note whose table could not be read has only the deposit of its front matter.
    const tabled = !!r.lines?.length;
    deposit += tabled ? depositSum(r.lines ?? []) : r.depositCents;
    if (!r.lines) continue;
    const explained = linesSum(r.lines) + (tabled ? 0 : r.depositCents);
    for (const l of r.lines) {
      const own = l.totalCents ?? 0;
      if (!own) continue;
      const aisle = categoryOf(l);
      perAisle.set(aisle, (perAisle.get(aisle) ?? 0) + own);
    }
    const rest = r.totalCents - explained;
    if (rest) perAisle.set("other", (perAisle.get("other") ?? 0) + rest);
  }
  const allRead = mine.every((r) => r.lines);
  return {
    year,
    months,
    chains: [...chains.values()].sort((a, b) => b.cents - a.cents || a.chain.localeCompare(b.chain)),
    ...(allRead
      ? {
          categories: AISLES.filter((a) => perAisle.get(a)).map((aisle) => ({
            aisle,
            cents: perAisle.get(aisle) ?? 0,
          })),
        }
      : {}),
    depositCents: deposit,
    totalCents: total,
    count: mine.length,
  };
}
