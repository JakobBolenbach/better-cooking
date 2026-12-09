// The sticky footer of the review (issue #513): Discard on the left, Save on the right as the one primary button, in the material of the cooking
// mode footer. The sentence about the save (a failed save, a warning) sits directly above the buttons. When the user discards after corrections, the
// footer asks first, like the recipe editor does. Part of the UI from src/ui/receiptReview.tsx, without Obsidian.
import { useEffect, useRef } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { tr } from "../i18n";

export function ReviewFooter(p: {
  /** The sentence directly above the buttons (a failed save). */
  notice?: ComponentChildren;
  saveLabel: string;
  saveDisabled: boolean;
  /** The question "discard your corrections?" replaces the buttons. */
  asking: boolean;
  onDiscard: () => void;
  onSave: () => void;
  onKeep: () => void;
  onConfirmDiscard: () => void;
}) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (p.asking) keep.current?.focus();
  }, [p.asking]);
  return (
    <div class="rz-bon-fuss">
      {p.asking ? (
        <p class="rz-bon-fuss-frage" role="alert">
          {tr("receiptsDiscardAsk")}
        </p>
      ) : (
        p.notice
      )}
      <div class="rz-bon-fuss-knoepfe">
        {p.asking ? (
          <>
            <button type="button" class="rz-knopf rz-knopf-gefahr" onClick={p.onConfirmDiscard}>
              {tr("receiptsCancel")}
            </button>
            <button type="button" class="rz-knopf rz-knopf-haupt" ref={keep} onClick={p.onKeep}>
              {tr("receiptsKeepEditing")}
            </button>
          </>
        ) : (
          <>
            <button type="button" class="rz-knopf" onClick={p.onDiscard}>
              {tr("receiptsCancel")}
            </button>
            <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.saveDisabled} onClick={p.onSave}>
              {p.saveLabel}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
