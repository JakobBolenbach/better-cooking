// Back and focus of the view of one item inside the page "Purchase history" (ADR 0014 "History view", part 10). No Obsidian.
import { useEffect, useRef } from "preact/hooks";
import type { RefObject } from "preact";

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
    else if (last.current !== undefined)
      [...(el?.querySelectorAll<HTMLElement>("[data-item]") ?? [])]
        .find((b) => b.dataset.item === last.current)
        ?.focus();
    last.current = key;
  }, [key]);
}
