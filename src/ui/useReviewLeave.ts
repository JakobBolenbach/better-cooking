// Leaving the review of a receipt (issue #513): Back, Esc and Discard go to the import step; after corrections they ask first. In a run of several receipts (issue #551) Discard skips the receipt and Back and Esc end the run (`how`). The question
// is shown by the footer of the review (src/ui/receiptFooter.tsx). While a save is on its way nothing leaves, and a save that answers for a
// review that was replaced meanwhile is not accepted. Without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { receiptChanged } from "../receiptEdit";
import type { Receipt } from "../receipts/types";

/** How the review is left: "discard" (the button), or "stop" (Back and Esc of a run of several receipts, `back`). */
export type LeaveHow = "discard" | "stop";

/** What the review gets from the page: report the receipt and the save, show the question. */
export interface ReviewLeave {
  asking: boolean;
  /** What the question is about: "stop" asks about the rest of the run too. */
  how?: LeaveHow;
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
  toImport: (how: LeaveHow) => void;
  /** What Back and Esc mean; the plain review has no difference. */
  back?: LeaveHow;
  /** Gives the App the way back for Esc while a review is open. */
  register?: (back: (() => void) | null) => void;
}) {
  const [asking, setAsking] = useState(false);
  const edited = useRef<Receipt | undefined>(undefined);
  const saving = useRef(false);
  const current = useRef(o.n);
  current.current = o.n;
  /** How the leave that is being asked about was meant. */
  const how = useRef<LeaveHow>("discard");
  const [askHow, setAskHow] = useState<LeaveHow>("discard");
  const leave = (h: LeaveHow = "discard") => {
    if (saving.current) return;
    how.current = h;
    setAskHow(h);
    if (o.read && edited.current && receiptChanged(o.read, edited.current)) setAsking(true);
    else {
      setAsking(false);
      o.toImport(h);
    }
  };
  const reviewing = !!o.read;
  useEffect(() => {
    // Esc with the question open answers it: keep reviewing.
    o.register?.(reviewing ? () => (asking ? setAsking(false) : leave(o.back ?? "discard")) : null);
    return () => o.register?.(null);
  }, [reviewing, asking, o.read]);
  const leaveProps: ReviewLeave = {
    asking,
    how: askHow,
    edit: (r) => void (edited.current = r),
    busy: (b) => void (saving.current = b),
    discard: () => leave("discard"),
    keep: () => setAsking(false),
    confirm: () => {
      setAsking(false);
      o.toImport(how.current);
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
