// The history of the receipts (ADR 0014 "History view", first version): spend per month, per chain and per category (the aisles of the shopping list),
// deposit on its own, one year at a time, EUR only. Pure, no Obsidian: the notes come in as the entries the index reads (src/receiptIndex.ts), the page
// is src/ui/receiptHistoryPage.tsx. Month and chain come from the front matter alone (`total`); the categories come from the table.
// Tested in tests/receiptHistory.test.ts.
import { AISLES, aisleOf, type AisleId } from "./aisles";
import { validDate } from "./receiptNote";
import type { ReceiptEntry } from "./receiptIndex";
import { parseMoney } from "./storesCells";
import type { ReceiptLine } from "./receipts/types";

/** A note that counts as one purchase of the history. */
export interface HistoryReceipt {
  path: string;
  chain: string;
  /** YYYY-MM-DD. */
  date: string;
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
  /** Notes with a date or a total that is not a number: not counted. */
  unreadable: number;
  /** Notes in another currency than EUR: not counted. */
  foreign: number;
  /** A receipt that lies in a second place (same year folder, file name and dedup): counted once; these are the paths of the other copies. */
  twice: string[];
  /** Notes with the same dedup and another file name or year folder: two purchases, or a sync tool's conflict copy. Each group is counted in full. */
  possibleDoubles: string[][];
}

const cents = (s: string): number | undefined => {
  const t = s.trim();
  if (!t) return undefined;
  const v = parseMoney(t.replace(/^-/, ""));
  return v === undefined ? undefined : Math.round(v * 100) * (t.startsWith("-") ? -1 : 1);
};

/** The year folder and the file name: with the dedup they tell one receipt from two (a path relative to a receipts folder differs between nested places). */
const placeKey = (path: string, dedup: string): string => {
  const parts = path.split("/");
  return `${parts.slice(-2).join("/").toLowerCase()}\n${dedup}`;
};

function receiptOf(e: ReceiptEntry): HistoryReceipt | "unreadable" | "foreign" {
  const f = e.fields;
  const total = cents(f.total);
  if (!validDate(f.date) || total === undefined) return "unreadable";
  if (f.currency && f.currency.toUpperCase() !== "EUR") return "foreign";
  const deposit = f.deposit ? cents(f.deposit) : 0;
  return {
    path: e.path,
    chain: f.chain || "?",
    date: f.date,
    totalCents: total,
    depositCents: deposit ?? 0,
    ...(e.lines ? { lines: e.lines } : {}),
  };
}

/** The purchases of the entries: unreadable and foreign notes left out (counted), one receipt in two places counted once, possible doubles named. */
export function readHistory(entries: readonly ReceiptEntry[]): HistoryNotes {
  const out: HistoryNotes = { receipts: [], unreadable: 0, foreign: 0, twice: [], possibleDoubles: [] };
  const seen = new Map<string, HistoryReceipt>();
  for (const e of [...entries].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const r = receiptOf(e);
    if (r === "unreadable" || r === "foreign") {
      out[r] += 1;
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
  /** In the order of the walk through the store, without empty categories; undefined while a table is not read. */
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
  const mine = receipts.filter((r) => Number(r.date.slice(0, 4)) === year);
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
    deposit += tabled ? (r.lines ?? []).reduce((s, l) => s + (l.depositCents ?? 0), 0) : r.depositCents;
    if (!r.lines) continue;
    let explained = tabled ? 0 : r.depositCents;
    for (const l of r.lines) {
      const part = (l.totalCents ?? 0) + (l.depositCents ?? 0);
      explained += part;
      const own = l.totalCents ?? 0;
      if (own) perAisle.set(categoryOf(l), (perAisle.get(categoryOf(l)) ?? 0) + own);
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
          categories: AISLES.filter((a) => perAisle.has(a)).map((aisle) => ({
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
