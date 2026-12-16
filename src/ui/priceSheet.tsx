// The sheet with the details of one item of the plan (#646, #659): product, pack, what you need, brand, offer and age as the page "Shopping plan" shows them, the two
// choices "Not this product" and "Always this one", and "Buy at" (the store of the item chosen by hand). An item without a price has no details, only "Buy at". One component for the
// shopping list by store and for the plan page; the choices are the plan page's (`useChoice`), so a tap writes the same thing everywhere. A tap on a choice closes the sheet. Part of the UI (Preact).
import { tr } from "../i18n";
import type { LineView } from "../shopPlanView";
import { Modal } from "./shared";
import { BuyAtChoice, type BuyAt } from "./buyAt";
import { LineBody, type OnChoice } from "./shopPlanParts";

export function PriceSheet(p: {
  /** The store whose line this is. */
  store: string;
  /** Unset for an item without a price: the sheet is about its name and its store. */
  line?: LineView;
  /** The item's name, for a sheet without a line. */
  name?: string;
  /** What a sheet without a line says about the price (no price in this plan, or none anywhere). */
  note?: string;
  /** Unset where nothing can be written: only the details are shown. */
  onChoice?: OnChoice;
  buy?: BuyAt;
  onClose: () => void;
}) {
  const choose: OnChoice | undefined = p.onChoice && ((c, what) => (p.onChoice?.(c, what), p.onClose()));
  const buy: BuyAt | undefined = p.buy && { ...p.buy, pick: (s) => (p.buy?.pick(s), p.onClose()) };
  const title = p.line ? tr("listSheetTitle", { store: p.store }) : (p.name ?? "");
  return (
    <Modal title={title} id="rz-preis-titel" onCloseView={p.onClose}>
      <div class="rz-preis-blatt">
        {p.line ? (
          <LineBody l={p.line} onChoice={choose} />
        ) : (
          <p class="rz-leise">{p.note ?? tr("listSheetNoPriceText")}</p>
        )}
        {buy && <BuyAtChoice buy={buy} />}
      </div>
    </Modal>
  );
}
