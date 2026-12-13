// Preview of the page "Purchase history" (ADR 0014): ?verlauf=1 shows a year of invented receipts (verlauf=leer: none, verlauf=hinweise: a currency, a
// broken date, a receipt in two places and a possible double, verlauf=lade: the tables are still being read, verlauf=lesen: the fields are still being read, verlauf=artikel: the view of one item (Milch) is open). The sums are the real ones
// (src/receiptHistory.ts); every receipt here is invented, nothing is read or written.
import { ingredientKey } from "../src/ingredientKey";
import { readHistory } from "../src/receiptHistory";
import type { ReceiptEntry, ReceiptFields } from "../src/receiptIndex";
import type { ReceiptLine } from "../src/receipts/types";
import type { ReceiptHistoryApi } from "../src/ui/receiptHistoryUi";
import { toast } from "./previewToast";

const L = (name: string, totalCents: number, o: Partial<ReceiptLine> = {}): ReceiptLine => ({
  name,
  totalCents,
  pack: "",
  item: "",
  kind: "",
  ...o,
});

// Relative to today, so the running month (the one accent bar) is always in the picture.
const NOW = new Date();
const Y = NOW.getFullYear();

const BASKETS: ReceiptLine[][] = [
  [
    L("KIWI GOLD", 316, { item: "Kiwi" }),
    L("HAFERDRINK", 218, { item: "Haferdrink" }),
    L("BROT DUNKEL", 249, { item: "Brot" }),
  ],
  [
    L("BANANEN", 197, { item: "Bananen" }),
    L("MILCH 1L", 109, { item: "Milch" }),
    L("PFAND EINWEG", 0, { totalCents: undefined, depositCents: 75 }),
  ],
  [
    L("SPAGHETTI", 129, { item: "Spaghetti" }),
    L("TOMATEN GESCH", 89, { item: "Tomaten" }),
    L("ZAHNPASTA", 195, { item: "Zahnpasta" }),
    L("KAFFEE", 599),
  ],
];

/** The prices of a few items move from receipt to receipt, so the item views have a course to show (invented numbers). */
function vary(l: ReceiptLine, i: number): ReceiptLine {
  const offer = i % 5 === 0;
  if (l.item === "Milch")
    return L(l.name, 99 + (i % 4) * 10 - (offer ? 20 : 0), {
      item: "Milch",
      pack: "1 l",
      kind: offer ? "offer" : "regular",
    });
  if (l.item === "Haferdrink")
    return L(l.name, 2 * (109 + (i % 3) * 10), {
      item: "Haferdrink",
      qty: 2,
      unit: "Stk",
      pack: "1 l",
      kind: "regular",
    });
  if (l.item === "Bananen") {
    const perKg = 189 + (i % 3) * 10;
    return L(l.name, Math.round(perKg * 0.8), {
      item: "Bananen",
      qty: 0.8,
      unit: "kg",
      unitCents: perKg,
      kind: "regular",
    });
  }
  if (l.item === "Kiwi") return L(l.name, 4 * 79, { item: "Kiwi", qty: 4, unit: "Stk", unitCents: 79 });
  return l;
}

function entry(path: string, date: string, chain: string, i: number, o: Partial<ReceiptFields> = {}): ReceiptEntry {
  const lines = BASKETS[i % BASKETS.length].map((l) => vary(l, i));
  const cents = lines.reduce((s, l) => s + (l.totalCents ?? 0) + (l.depositCents ?? 0), 0);
  const deposit = lines.reduce((s, l) => s + (l.depositCents ?? 0), 0);
  return {
    path,
    lines,
    fields: {
      chain,
      date,
      time: "",
      total: (cents / 100).toFixed(2),
      currency: "EUR",
      deposit: deposit ? (deposit / 100).toFixed(2) : "",
      dedup: `h${path.length}${i}${date}`,
      original: "",
      ...o,
    },
  };
}

function entries(mode: string | null): ReceiptEntry[] {
  if (mode === "leer") return [];
  const chains = ["REWE", "Penny", "REWE", "Lidl"];
  const out: ReceiptEntry[] = [];
  for (let m = 1; m <= NOW.getMonth() + 1; m++) {
    for (let k = 0; k < 2 + (m % 3); k++) {
      const date = `${Y}-${String(m).padStart(2, "0")}-${String(3 + k * 7).padStart(2, "0")}`;
      out.push(
        entry(
          `Better Cooking/Private/Receipts/${Y}/${date} ${chains[(m + k) % 4]} a${m}${k}.md`,
          date,
          chains[(m + k) % 4],
          m + k,
        ),
      );
    }
  }
  out.push(entry(`Better Cooking/Private/Receipts/${Y - 1}/${Y - 1}-12-20 Penny z1.md`, `${Y - 1}-12-20`, "Penny", 1));
  if (mode === "hinweise") {
    // The total is below its line: a discount of no line, so "Other" is negative (drawn without a bar). And a deposit that is no number.
    out.push({
      path: `Better Cooking/Private/Receipts/${Y}/${Y}-06-09 Lidl r1.md`,
      lines: [L("MILCH 1L", 500, { item: "Milch" })],
      fields: { ...entry("x", `${Y}-06-09`, "Lidl", 0).fields, total: "4.00", deposit: "", dedup: "r1" },
    });
    out.push(
      entry(`Better Cooking/Private/Receipts/${Y}/${Y}-06-10 Lidl p1.md`, `${Y}-06-10`, "Lidl", 0, { deposit: "n/a" }),
    );
    out.push(
      entry(`Better Cooking/Private/Receipts/${Y}/${Y}-05-01 Shop u1.md`, `${Y}-05-01`, "Shop", 0, { currency: "USD" }),
    );
    out.push(entry(`Better Cooking/Private/Receipts/${Y}/kaputt.md`, "2026-13-99", "Shop", 0));
    const first = out[0];
    out.push({ ...first, path: first.path.replace("Better Cooking/Private/Receipts", "Private/Receipts") });
    // Three groups of possible doubles, each on its own row.
    for (const i of [1, 2, 3]) out.push({ ...out[i], path: out[i].path.replace(".md", " (conflicted copy).md") });
  }
  return out;
}

/** The item the preview opens at once for ?verlauf=artikel (its key is the one of the shopping list). */
export const previewHistoryItem = (mode: string | null): string | undefined =>
  mode === "artikel" ? ingredientKey("Milch") : undefined;

export function previewReceiptHistory(o: { mode: string | null }): ReceiptHistoryApi {
  const notes = readHistory(entries(o.mode));
  return {
    heads: (progress) =>
      o.mode === "lesen"
        ? new Promise(() => progress(12, 30))
        : Promise.resolve({ ...notes, receipts: notes.receipts.map(({ lines: _lines, ...r }) => r) }),
    bodies: (progress) =>
      o.mode === "lade"
        ? new Promise(() => progress(12, 30))
        : Promise.resolve(notes).then((n) => (progress(n.receipts.length, n.receipts.length), n)),
    onChange: () => () => undefined,
    openNote: (path) => toast(`Open ${path}`),
  };
}
