// The store of an item chosen by hand (#659, ADR 0012, amended 16.12.2026): a row of the product choices table of the Stores note (src/productChoices.ts,
// `| Item | Store | Product | Choice |`) with an empty product and the choice word "hier kaufen" / "buy here". One row per item at most: a new store replaces
// the row, "Automatic" removes it. The same write rules as the product choices: the plugin owns only these rows (and the section with its table when it creates
// them), every other line stays byte for byte, typed text is defused and pipes are escaped, a note that has moved on is never changed in a wrong place (a removal
// names the store the page saw), the word is read in both languages and written in the note's language. The reading side of the planner is `parseItemPins`; a
// reader that does not know the word skips the row (it has no product). Pure, no Obsidian. Tested in tests/itemStorePins.test.ts.

import { ingredientKey } from "./ingredientKey";
import { oneLine } from "./lineEscape";
import { linesOf } from "./noteSections";
import type { NoteLang } from "./noteFormat";
import { cleanStoreName } from "./shopping";
import { editLines, insertBlock, type EditResult } from "./noteEdit";
import { CHOICE_HEADING, isRow, joinRow, splitRow } from "./storesCells";
import { storeId } from "./storesNote";
import { keyerOf } from "./chainKeys";
import { PIN_WORDS, addTable, locate, newTable, readPinRow, rowCells, width } from "./productChoices";

/** One pinned item: the item as written and the store's name. */
export interface ItemPin {
  item: string;
  store: string;
}

export type PinEdit =
  /** Buy the item at the store (replaces the pin of the item, whatever store it named). */
  | ({ kind: "set" } & ItemPin)
  /** Back to the plan's choice: removes the pin of the item, only while it still names this store. */
  | ({ kind: "remove" } & ItemPin)
  /** Several choices taken back in one write (#690), each only while it still names its store. */
  | { kind: "removeMany"; pins: ItemPin[] };

const sameItem = (a: string, b: string): boolean => ingredientKey(a) === ingredientKey(b);
/**
 * Do two store cells name the same store? A branch name, a stop name or a chain's name of the note's own table name the same chain, as the planner reads them (`keyerOf`): the page
 * writes the name of the plan's store, a hand-written row may say "Aldi" for a store the plan calls "Aldi Nord".
 */
function sameStoreIn(lines: string[]): (a: string, b: string) => boolean {
  const keyer = keyerOf(lines.join("\n"));
  const id = (name: string): string => storeId(cleanStoreName(keyer.refOf(name)?.name ?? name));
  return (a, b) => id(a) === id(b);
}

/** The pins of a Stores note: one per item (the later row wins when a sync merge or a hand edit left two), in the order of the table. */
export function parseItemPins(text: string): ItemPin[] {
  const { lines, table } = locate(linesOf(text));
  if (!table) return [];
  const by = new Map<string, ItemPin>();
  for (let i = table.first; i <= table.last; i++) {
    const pin = readPinRow(splitRow(lines[i]), table.cols);
    if (!pin) continue;
    const key = ingredientKey(pin.item);
    by.delete(key);
    by.set(key, pin);
  }
  return [...by.values()];
}

/** The rows of the table that pin this item (any store), last first so they can be removed in place. */
function pinRows(lines: string[], item: string): number[] {
  const { table } = locate(lines);
  if (!table) return [];
  const rows: number[] = [];
  for (let i = table.last; i >= table.first; i--) {
    const pin = readPinRow(splitRow(lines[i]), table.cols);
    if (pin && sameItem(pin.item, item)) rows.push(i);
  }
  return rows;
}

function setPin(lines: string[], e: ItemPin, lang: NoteLang): void {
  const pin = { item: oneLine(e.item), store: e.store, product: "" };
  if (!ingredientKey(pin.item) || !storeId(cleanStoreName(pin.store))) return;
  const cells = rowCells(pin, PIN_WORDS[lang]);
  const found = locate(lines);
  if (!found.section) return void insertBlock(lines, [`## ${CHOICE_HEADING[lang]}`, "", ...newTable(cells, lang)]);
  if (!found.table) {
    const { start, end } = found.section;
    // A table of another shape in the section belongs to the user: leave it alone.
    if (lines.some((l, i) => i > start && i <= end && !found.skip[i] && isRow(l))) return;
    return addTable(lines, found.section, newTable(cells, lang));
  }
  const { table } = found;
  const old = pinRows(lines, pin.item);
  const [last] = old;
  // The same store, once: nothing to write.
  if (old.length === 1 && sameStoreIn(lines)(readPinRow(splitRow(lines[last]), table.cols)?.store ?? "", pin.store))
    return;
  for (const i of old) lines.splice(i, 1);
  const at = locate(lines).table?.last ?? table.last;
  lines.splice(at + 1, 0, joinRow(width(lines, table, cells)));
}

function removePin(lines: string[], e: ItemPin): void {
  const { table } = locate(lines);
  if (!table) return;
  const same = sameStoreIn(lines);
  for (const i of pinRows(lines, e.item)) {
    const pin = readPinRow(splitRow(lines[i]), table.cols);
    if (pin && same(pin.store, e.store)) lines.splice(i, 1);
  }
}

/** One change on the lines of the Stores note; `own` is the language the note shows (see `editLines`). */
export function changePinLines(lines: string[], edit: PinEdit, own: NoteLang): void {
  if (edit.kind === "set") setPin(lines, edit, own);
  else if (edit.kind === "removeMany") for (const pin of edit.pins) removePin(lines, pin);
  else removePin(lines, edit);
}

/** Applies one change of the page to the text of the note; `lang` is the device's language, used only for a note that shows none of its own. */
export const editItemPin = (text: string, edit: PinEdit, lang: NoteLang): EditResult =>
  editLines(text, lang, (lines, own) => {
    changePinLines(lines, edit, own);
    return undefined;
  });
