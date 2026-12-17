// The sheet with the details of one item of the plan (#646, #659, #673): product, pack, what you need, brand, offer and age as the page "Shopping plan" shows them, and "Buy at"
// (the store of the item chosen by hand). An item without a price has no details, only "Buy at". One component for the shopping list by store and for the plan page; a tap on a
// store closes the sheet. Part of the UI (Preact).
import { tr } from "../i18n";
import type { LineView } from "../shopPlanView";
import { Modal } from "./shared";
import type { BuyAt } from "./buyAt";
import { BuyAtChoice } from "./buyAtChoice";
import { LineBody } from "./shopPlanParts";

export function PriceSheet(p: {
  /** The store whose line this is. */
  store: string;
  /** Unset for an item without a price: the sheet is about its name and its store. */
  line?: LineView;
  /** The item's name, for a sheet without a line. */
  name?: string;
  /** What a sheet without a line says about the price (no price in this plan, or none anywhere). */
  note?: string;
  /** A product choice of the user in the Stores note applies to the line: the sheet says so (it is changed in the note only). */
  own?: boolean;
  /** Unset where nothing can be written: only the details are shown. */
  buy?: BuyAt;
  onClose: () => void;
}) {
  const buy: BuyAt | undefined = p.buy && { ...p.buy, pick: (s) => (p.buy?.pick(s), p.onClose()) };
  const title = p.line ? tr("listSheetTitle", { store: p.store }) : (p.name ?? "");
  return (
    <Modal title={title} id="rz-preis-titel" onCloseView={p.onClose}>
      <div class="rz-preis-blatt">
        {p.line ? (
          <LineBody l={p.line} {...(p.own ? { own: true } : {})} />
        ) : (
          <p class="rz-leise">{p.note ?? tr("listSheetNoPriceText")}</p>
        )}
        {buy && <BuyAtChoice buy={buy} />}
      </div>
    </Modal>
  );
}
