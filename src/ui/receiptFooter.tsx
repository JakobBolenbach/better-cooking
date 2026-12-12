// The sticky footer of the review (issue #513): Discard on the left, Save on the right as the one primary button, in the material of the cooking
// mode footer. A failed save is told directly above the buttons. When the user discards after corrections, the
// footer asks first, like the recipe editor does. Part of the UI from src/ui/receiptReview.tsx, without Obsidian.
import { useEffect, useRef } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { tr } from "../i18n";

export function ReviewFooter(p: {
  /** The message directly above the buttons (a failed save). */
  notice?: ComponentChildren;
  /** The text of the left button; "Discard" unless a run of several receipts calls it "Skip". */
  discardLabel?: string;
  saveLabel: string;
  saveDisabled: boolean;
  /** A save is on its way: Discard waits. */
  busy: boolean;
  /** The question "discard your corrections?" replaces the buttons. */
  asking: boolean;
  /** The text of that question where it is another one (the end of a run of several receipts). */
  askText?: string;
  onDiscard: () => void;
  onSave: () => void;
  onKeep: () => void;
  onConfirmDiscard: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  const discard = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    // The question takes the focus on the safe answer; after "Keep reviewing" the focus goes back to the button that asked.
    if (p.asking) keep.current?.focus();
    else if (was.current) discard.current?.focus();
    was.current = p.asking;
  }, [p.asking]);
  return (
    <div class="rz-bon-fuss">
      {p.asking ? (
        <p class="rz-bon-fuss-frage" role="alert">
          {p.askText ?? tr("receiptsDiscardAsk")}
        </p>
      ) : (
        p.notice
      )}
      {/* The order of the recipe editor: the safe answer left, the one that throws away right as danger; own keys, so the click that opens the question never lands on the answer. */}
      {p.asking ? (
        <div class="rz-bon-fuss-knoepfe" key="frage">
          <button type="button" class="rz-knopf" ref={keep} onClick={p.onKeep}>
            {tr("receiptsKeepEditing")}
          </button>
          <button type="button" class="rz-knopf rz-knopf-gefahr" onClick={p.onConfirmDiscard}>
            {tr("receiptsCancel")}
          </button>
        </div>
      ) : (
        <div class="rz-bon-fuss-knoepfe" key="knoepfe">
          <button type="button" class="rz-knopf" ref={discard} disabled={p.busy} onClick={p.onDiscard}>
            {p.discardLabel ?? tr("receiptsCancel")}
          </button>
          <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.saveDisabled} onClick={p.onSave}>
            {p.saveLabel}
          </button>
        </div>
      )}
    </div>
  );
}
