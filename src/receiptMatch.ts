// What the review proposes for a line (ADR 0014 "Receipt notes", matching): the earlier choice of the user for the same printed name at the same chain,
// read back from the receipt notes, comes first; else the list item key of the printed name (`ingredientKey`). A pack size from an earlier receipt is only a
// suggestion the review shows marked; it is never filled in silently. Nothing is stored apart from the notes. Pure, tested in tests/receiptMatch.test.ts.
import { nameKey } from "./folder";
import { ingredientKey } from "./ingredientKey";
import type { ReceiptLine } from "./receipts/types";

/** What an earlier receipt of a chain said about a printed name. */
export interface Remembered {
  item: string;
  pack: string;
}

/** The memory: chain and printed name to the latest choice. */
export type Memory = Map<string, Remembered>;

const keyOf = (chain: string, name: string): string =>
  `${nameKey(chain)}\n${nameKey(name.trim().replace(/\s+/g, " "))}`;

/** A receipt note as the memory needs it. */
export interface NoteChoices {
  chain: string;
  /** YYYY-MM-DD; a later receipt overrides an earlier one. */
  date: string;
  lines: readonly ReceiptLine[];
}

/** The memory from the notes: per chain and printed name the choice of the latest receipt that has an item or a pack for it. */
export function buildMemory(notes: readonly NoteChoices[]): Memory {
  const dates = new Map<string, string>();
  const memory: Memory = new Map();
  for (const n of notes) {
    for (const l of n.lines) {
      if (!l.name || (!l.item && !l.pack)) continue;
      const k = keyOf(n.chain, l.name);
      if ((dates.get(k) ?? "") > n.date) continue;
      dates.set(k, n.date);
      memory.set(k, { item: l.item, pack: l.pack });
    }
  }
  return memory;
}

/** A line the review proposes something for: it has a price and is no deposit. */
const proposable = (l: ReceiptLine): boolean => l.totalCents !== undefined && l.depositCents === undefined && !!l.name;

/** The item key for a printed name when the memory has none: empty for a name without letters. */
export const guessItem = (name: string): string => ingredientKey(name.toLowerCase());

/** The proposal for one line: the remembered item, else the key of the name; the remembered pack as a suggestion only. */
export function propose(memory: Memory, chain: string, line: ReceiptLine): { item: string; packHint: string } {
  if (!proposable(line)) return { item: "", packHint: "" };
  const known = memory.get(keyOf(chain, line.name));
  return { item: known?.item || guessItem(line.name), packHint: known?.pack ?? "" };
}
