// Leaving the review of a receipt (issue #513): Back, Esc and Discard go to the import step; after corrections they ask first. The question
// is shown by the footer of the review (src/ui/receiptFooter.tsx). While a save is on its way nothing leaves, and a save that answers for a
// review that was replaced meanwhile is not accepted. Without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { receiptChanged } from "../receiptEdit";
import type { Receipt } from "../receipts/types";

/** What the review gets from the page: report the receipt and the save, show the question. */
export interface ReviewLeave {
  asking: boolean;
  /** The receipt as corrected, reported on every render (read again on a click, so it is never behind). */
  edit: (r: Receipt) => void;
  /** A save is on its way: nothing leaves. */
  busy: (b: boolean) => void;
  discard: () => void;
  keep: () => void;
  confirm: () => void;
}

export function useReviewLeave(o: {
  /** The receipt of the review that is open, as read; undefined when no review is open. */
  read: Receipt | undefined;
  /** Counts the reviews (a replaced draft is a new one). */
  n: number;
  toImport: () => void;
  /** Gives the App the way back for Esc while a review is open. */
  register?: (back: (() => void) | null) => void;
}) {
  const [asking, setAsking] = useState(false);
  const edited = useRef<Receipt | undefined>(undefined);
  const saving = useRef(false);
  const current = useRef(o.n);
  current.current = o.n;
  const leave = () => {
    if (saving.current) return;
    if (o.read && edited.current && receiptChanged(o.read, edited.current)) setAsking(true);
    else {
      setAsking(false);
      o.toImport();
    }
  };
  const reviewing = !!o.read;
  useEffect(() => {
    // Esc with the question open answers it: keep reviewing.
    o.register?.(reviewing ? () => (asking ? setAsking(false) : leave()) : null);
    return () => o.register?.(null);
  }, [reviewing, asking, o.read]);
  const leaveProps: ReviewLeave = {
    asking,
    edit: (r) => void (edited.current = r),
    busy: (b) => void (saving.current = b),
    discard: leave,
    keep: () => setAsking(false),
    confirm: () => {
      setAsking(false);
      o.toImport();
    },
  };
  return {
    asking,
    leave,
    leaveProps,
    /** True for a save of the review that is still the open one; then the question is closed too. */
    accept: (n: number) => {
      if (current.current !== n) return false;
      setAsking(false);
      return true;
    },
    reset: () => setAsking(false),
  };
}
