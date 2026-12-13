// The state of the review screen (ADR 0014): the receipt being corrected, the selection, which line is which when one is removed, and the duplicate question.
// Pure state, no Obsidian; the corrections themselves are src/receiptEdit.ts.
import { useEffect, useState } from "preact/hooks";
import { markRegular, patchLine, removeLine } from "../receiptEdit";
import type { ReceiptSession } from "../receiptSession";
import type { ReceiptDraft } from "../receiptsService";
import type { Receipt, ReceiptLine } from "../receipts/types";
import type { ReceiptsApi } from "./receiptsUi";

/** `key` is the draft as the session holds it: what the user did to it is kept in the session and found again when the page is shown again (#601). */
export function useReview(draft: ReceiptDraft, api: ReceiptsApi, session: ReceiptSession, key: ReceiptDraft) {
  const saved = session.recall(key);
  const [receipt, setReceipt] = useState<Receipt>(saved?.receipt ?? draft.receipt);
  /** A line keeps its id while the cells are edited and when another line is removed, so its fields keep the focus and their text. */
  const [ids, setIds] = useState(() => saved?.ids ?? draft.receipt.lines.map((_, i) => i));
  const [hints, setHints] = useState(saved?.hints ?? draft.packHints);
  const [revs, setRevs] = useState(() => saved?.revs ?? draft.receipt.lines.map(() => 0));
  const [selected, setSelected] = useState<ReadonlySet<number>>(saved?.selected ?? new Set());
  session.remember(key, { receipt, ids, hints, revs, selected });
  const [duplicate, setDuplicate] = useState<string | undefined>();
  // The duplicate question is asked again when what the hash is made of changes (chain, date, time, total, number of lines).
  const hashKey = [receipt.chain, receipt.date, receipt.time, receipt.totalCents, receipt.lines.length].join("|");
  useEffect(() => {
    let live = true;
    void api.duplicate(receipt).then((path) => live && setDuplicate(path));
    return () => void (live = false);
  }, [hashKey]);
  return {
    receipt,
    setReceipt,
    ids,
    hints,
    revs,
    selected,
    duplicate,
    patch(i: number, p: Partial<ReceiptLine>) {
      setReceipt(patchLine(receipt, i, p));
      // A cell the host sets itself (the suggested pack) gets a new revision so the field shows it.
      if ("pack" in p) setRevs(revs.map((v, j) => (j === i ? v + 1 : v)));
    },
    remove(i: number) {
      setReceipt(removeLine(receipt, i));
      setIds(ids.filter((_, j) => j !== i));
      setHints(hints.filter((_, j) => j !== i));
      setRevs(revs.filter((_, j) => j !== i));
      setSelected(new Set([...selected].filter((j) => j !== i).map((j) => (j > i ? j - 1 : j))));
    },
    select(i: number, on: boolean) {
      setSelected(new Set(on ? [...selected, i] : [...selected].filter((j) => j !== i)));
    },
    markRegular: () => setReceipt(markRegular(receipt, selected)),
  };
}
