// Shopping list page (issue #64): the list note shown as a checklist; the note stays the storage.
// Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import type { ComponentChildren } from "preact";
import { useMemo, useRef, useState } from "preact/hooks";
import { shoppingView, type ShoppingEdit } from "../shoppingEdit";
import { AddField, ShoppingList } from "./shoppingParts";
import { RecipeBar } from "./recipeBar";
import { useRecipeFilter } from "./useRecipeFilter";
import { PageTitle } from "./pageTitle";
import { Icon } from "./icons";
import type { ShoppingUi } from "./shoppingUi";
import { useShoppingEdits } from "./useShoppingEdits";
import { language, tr } from "../i18n";
import type { Contributions } from "../listRecipes";

export function ShoppingPage(p: {
  /** Text of the list note ("" without a note). */
  text: string;
  /** What the recipes bring to the list (asked for while the page is shown): amounts per recipe on a shared line, and the exact amount when a recipe is removed. */
  known?: () => Contributions;
  /** The titles of all recipes of the vault (asked for while the page is shown): a title an older version cut into pieces is one recipe again. */
  titles?: () => ReadonlySet<string>;
  /** Resolves to true when the note changed. */
  onEdit: (edit: ShoppingEdit) => Promise<boolean>;
  ui: ShoppingUi;
  onOpenNote: () => void;
  /** Opens the page "Stores & prices"; unset (the price comparison is off, ADR 0020): no button. */
  onStores?: () => void;
  /** Opens the page "Shopping plan"; unset (the price comparison is off, ADR 0020): no button. */
  onPlan?: () => void;
  /** The link to the page Cards (unset: no link). */
  onCards?: () => void;
  /** Opens the purchase history, the way to the receipts; it does not depend on the price comparison (unset: no chip). */
  onReceipts?: () => void;
  /** A notice about two notes for the list, shown under the title. */
  conflict?: ComponentChildren;
  onBack: () => void;
}) {
  // Asked for here, so it is only worked out while the page is shown (the host keeps the last result).
  const known = p.known?.();
  const titles = p.titles?.();
  const view = useMemo(() => shoppingView(p.text, known, titles), [p.text, known, titles, language()]);
  const { filter, shown } = useRecipeFilter(view, p.ui);
  const [draft, setDraft] = useState("");
  const [showDone, setShowDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const edits = useShoppingEdits({
    text: p.text,
    shown,
    filter,
    root,
    ui: p.ui,
    showDone,
    draft,
    setDraft,
    onEdit: p.onEdit,
    known,
    titles,
  });
  return (
    <div class="rz-uebersicht rz-seite-schmal rz-einkauf" ref={root}>
      <PageTitle
        title={tr("pageShopping")}
        note={{ label: tr("shoppingOpenNote"), onOpen: p.onOpenNote }}
        onBack={p.onBack}
      />
      {p.conflict}
      {(p.onPlan || p.onStores || p.onCards || p.onReceipts) && (
        <div class="rz-ek-links">
          {p.onPlan && (
            <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onPlan}>
              <Icon n="regler" large={15} /> {tr("shopPlanButton")}
            </button>
          )}
          {p.onStores && (
            <button type="button" class="rz-knopf rz-knopf-klein" onClick={p.onStores}>
              <Icon n="wagen" large={15} /> {tr("storesLink")}
            </button>
          )}
          {p.onCards && (
            <button type="button" class="rz-knopf rz-knopf-klein" aria-label={tr("cardsLinkLabel")} onClick={p.onCards}>
              <Icon n="karte" large={15} /> {tr("cardsLink")}
            </button>
          )}
          {p.onReceipts && (
            <button
              type="button"
              class="rz-knopf rz-knopf-klein"
              aria-label={tr("receiptsLinkLabel")}
              onClick={p.onReceipts}
            >
              <Icon n="verlauf" large={15} /> {tr("receiptsLink")}
            </button>
          )}
        </div>
      )}
      <div class="rz-sr" role="status" aria-live="polite" aria-atomic="true">
        {edits.said}
      </div>
      <AddField draft={draft} onDraft={setDraft} onSubmit={() => void edits.add()} />
      <RecipeBar
        recipes={view.recipes}
        filter={filter}
        onFilter={p.ui.setFilter}
        ask={p.ui.ask}
        onAsk={p.ui.setAsk}
        onRemove={edits.removeRecipe}
      />
      <ShoppingList
        view={shown}
        ui={p.ui}
        filter={filter}
        showDone={showDone}
        onShowDone={setShowDone}
        onCheck={edits.check}
        onRemove={edits.remove}
        onClear={edits.clearDone}
      />
    </div>
  );
}
