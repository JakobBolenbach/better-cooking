// The hint "the shopping plan still needs your place or a store" (issue #330, owner input 6), shown on the page "Shopping plan" and the page
// "Stores & prices" when `needsInput` (src/nearHint.ts) says so. The button leads to the block "Where do you shop?". Part of the UI (Preact).
import { tr } from "../i18n";

export function NeedsInputHint(p: { onNear: () => void }) {
  return (
    <div class="rz-near-fehlt" role="note" data-needs-input>
      <p>{tr("nearNeeded")}</p>
      <button type="button" class="rz-knopf rz-knopf-haupt" onClick={p.onNear}>
        {tr("nearNeededButton")}
      </button>
    </div>
  );
}
