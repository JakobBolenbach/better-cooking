// The shopping list by store (#646): the plan line at the top, a section per store of the plan with its subtotal and the open rows in the order of the walk,
// the price at the right of a row, and the last section "No price". Display only; the grouping is src/shoppingByStore.ts and the plan is the one of the page
// "Shopping plan". Part of the UI from src/ui/shoppingPage.tsx (Preact).
import type { ComponentChildren, JSX } from "preact";
import { isEstimate, type ByStore, type PlanSummary, type StoreItem } from "../shoppingByStore";
import type { ShoppingRow } from "../shoppingEdit";
import { tr } from "../i18n";
import { Icon } from "./icons";
import { money } from "./shopPlanParts";

/** "Plan: Aldi Süd + Kaufland · ca. 38,72 € · 4 von 12 mit Preis" with a chevron; opens the page "Shopping plan". */
export function PlanLine(p: { summary: PlanSummary; onOpen: () => void }) {
  const { summary: s } = p;
  const line = tr("listPlanLine", {
    stores: s.stores.join(" + "),
    sum: money(s.total),
    priced: s.priced,
    open: s.open,
  });
  return (
    <button type="button" class="rz-ek-planzeile" aria-label={tr("listPlanLineLabel", { line })} onClick={p.onOpen}>
      <span>{line}</span>
      <Icon n="rechts" large={18} />
    </button>
  );
}

/** The price of a row: a button that opens the sheet ("ca." for an estimate, the offer marked); a row the plan merged into another line says so instead. */
function RowPrice(p: { item: StoreItem; onOpen: () => void }) {
  const { line, row } = p.item;
  if (p.item.included) return <span class="rz-leise rz-ek-preis-drin">{tr("listPriceIncluded")}</span>;
  const text = isEstimate(line) ? tr("listPriceEstimate", { price: money(line.price) }) : money(line.price);
  return (
    <button
      type="button"
      class="rz-ek-preis"
      aria-label={tr("listPriceDetails", { item: row.name, price: text })}
      onClick={p.onOpen}
    >
      <span>{text}</span>
      {line.offer && <small>{tr("shopPlanOffer")}</small>}
    </button>
  );
}

function Heading(p: { children: ComponentChildren; sum?: number }) {
  return (
    <div class="rz-ek-laden-kopf">
      <h2 class="rz-ek-laden-titel">{p.children}</h2>
      {p.sum !== undefined && <span class="rz-ek-laden-summe">{money(p.sum)}</span>}
    </div>
  );
}

/** The sections of the list by store. `row` draws a row with its price (the page's own row: checking off, details and removing work as in the other sorts). */
export function StoreRows(p: {
  by: ByStore;
  row: (r: ShoppingRow, price?: ComponentChildren) => JSX.Element;
  onPrice: (store: string, item: StoreItem) => void;
}) {
  return (
    <>
      {p.by.sections.map((s) => (
        <section key={s.store} class="rz-ek-gruppe">
          <Heading sum={s.sum}>{s.store}</Heading>
          <ul class="rz-ek-liste">
            {s.items.map((i) => p.row(i.row, <RowPrice item={i} onOpen={() => p.onPrice(s.store, i)} />))}
          </ul>
        </section>
      ))}
      {p.by.unpriced.length > 0 && (
        <section class="rz-ek-gruppe">
          <Heading>{tr("listNoPrice")}</Heading>
          {p.by.sections.length > 0 && <p class="rz-leise rz-ek-laden-hinweis">{tr("listNoPriceHint")}</p>}
          <ul class="rz-ek-liste">{p.by.unpriced.map((r) => p.row(r))}</ul>
        </section>
      )}
    </>
  );
}
