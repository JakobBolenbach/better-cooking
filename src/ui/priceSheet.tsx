// The sheet with the details of one plan line (#646): product, pack, what you need, brand, offer and age as the page "Shopping plan" shows them, and the two
// choices "Not this product" and "Always this one". One component for the shopping list by store and for the plan page; the choices are the plan page's
// (`useChoice`), so a tap writes the same thing everywhere. A tap on a choice closes the sheet. Part of the UI (Preact).
import { tr } from "../i18n";
import type { LineView } from "../shopPlanView";
import { Modal } from "./shared";
import { LineBody, type OnChoice } from "./shopPlanParts";

export function PriceSheet(p: {
  /** The store whose line this is. */
  store: string;
  line: LineView;
  /** Unset where nothing can be written: only the details are shown. */
  onChoice?: OnChoice;
  onClose: () => void;
}) {
  const choose: OnChoice | undefined = p.onChoice && ((c, what) => (p.onChoice?.(c, what), p.onClose()));
  return (
    <Modal
      title={tr("listSheetTitle", { store: p.store })}
      id="rz-preis-titel"
      onCloseView={p.onClose}
      footer={
        <button type="button" class="rz-knopf" onClick={p.onClose}>
          {tr("listSheetClose")}
        </button>
      }
    >
      <div class="rz-preis-blatt">
        <LineBody l={p.line} onChoice={choose} />
      </div>
    </Modal>
  );
}
