// Shopping list page (issue #64): the list note shown as a checklist; the note stays the storage.
// Part of the UI from src/ui/App.tsx (Preact), without Obsidian.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { shoppingView, type ShoppingEdit } from "../shoppingEdit";
import { AddField, RecipeBar, ShoppingList } from "./shoppingParts";
import { activeFilter, filterView } from "../shoppingFilter";
import { PageTitle } from "./pageTitle";
import type { ShoppingUi } from "./shoppingUi";
import { useShoppingEdits } from "./useShoppingEdits";
import { language, tr } from "../i18n";
import type { Contributions } from "../listRecipes";

export function ShoppingPage(p: {
  /** Text of the list note ("" without a note). */
  text: string;
  /** What the recipes bring to the list (asked for while the page is shown): amounts per recipe on a shared line, and the exact amount when a recipe is removed. */
  known?: () => Contributions;
  /** Resolves to true when the note changed. */
  onEdit: (edit: ShoppingEdit) => Promise<boolean>;
  ui: ShoppingUi;
  onOpenNote: () => void;
  /** A notice about two notes for the list, shown under the title. */
  conflict?: ComponentChildren;
  onBack: () => void;
}) {
  // Asked for here, so it is only worked out while the page is shown (the host keeps the last result).
  const known = p.known?.();
  const view = useMemo(() => shoppingView(p.text, known), [p.text, known, language()]);
  // Show only one recipe's lines (#248); a recipe that is gone from the list no longer filters.
  const filter = activeFilter(view, p.ui.filter);
  const shown = useMemo(() => filterView(view, filter), [view, filter]);
  useEffect(() => {
    if (p.ui.filter !== null && filter === null) p.ui.setFilter(null);
  }, [p.ui.filter, filter]);
  const [draft, setDraft] = useState("");
  const [showDone, setShowDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const edits = useShoppingEdits({
    text: p.text,
    view,
    shown,
    root,
    ui: p.ui,
    showDone,
    draft,
    setDraft,
    onEdit: p.onEdit,
    known,
  });
  return (
    <div class="rz-uebersicht rz-einkauf" ref={root}>
      <PageTitle
        title={tr("pageShopping")}
        note={{ label: tr("shoppingOpenNote"), onOpen: p.onOpenNote }}
        onBack={p.onBack}
      />
      {p.conflict}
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
        showDone={showDone}
        onShowDone={setShowDone}
        onCheck={edits.check}
        onRemove={edits.remove}
        onClear={edits.clearDone}
      />
    </div>
  );
}
