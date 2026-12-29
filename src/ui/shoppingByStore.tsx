// The shopping list by store (#646): the plan line at the top, a section per store of the plan with its subtotal and the open rows in the order of the walk,
// the price at the right of a row (only "Offer" under it). An item the plan does not buy is a row of the store where the plan buys most, with its estimate if it has one. Display only; the grouping is src/shoppingByStore.ts and the plan is the one of the page
// "Shopping plan". Part of the UI from src/ui/shoppingPage.tsx (Preact).
import { Fragment, type ComponentChildren, type JSX } from "preact";
import { cents } from "../money";
import {
  isEstimate,
  oldestSeen,
  type ByStore,
  type PlanSummary,
  type StoreItem,
  type SumCount,
} from "../shoppingByStore";
import type { ShoppingRow } from "../shoppingEdit";
import type { LineView, StandIn } from "../shopPlanView";
import { tr } from "../i18n";
import { Icon } from "./icons";
import { money, shortDate } from "./shopPlanParts";
import { sumText } from "../shopPlanAdvice";

/** What the sum of the plan line holds beyond the store sums: travel, the cost of extra stores or both, as one amount; "" for neither. */
function beyondItems({ travel, extraStores }: PlanSummary): string {
  if (!travel && !extraStores) return "";
  const key = !extraStores ? "listPlanLineTravel" : !travel ? "listPlanLineStores" : "listPlanLineBoth";
  return tr(key, { sum: money(cents(travel + extraStores)) });
}

/** The parts of the plan line: the stores, the sum, the count and what the sum holds beyond the items. */
function planLineParts(s: PlanSummary): string[] {
  return [
    s.stores.length ? tr("listPlanLine", { stores: s.stores.join(" + ") }) : tr("listPlanLineNoStore"),
    sumText(s.total, s.estimated),
    tr("listPlanLineCount", { priced: s.priced, open: s.open }),
    beyondItems(s),
  ].filter(Boolean);
}

/**
 * "Plan: Aldi Nord + REWE · 12,40 € · 11 von 16 mit Preis · inkl. 2,10 € Fahrt" with a chevron; opens the page "Shopping plan". It wraps between its
 * parts: the stores may break, a sum or a count only where it is wider than the line.
 */
export function PlanLine(p: { summary: PlanSummary; onOpen: () => void }) {
  const all = planLineParts(p.summary);
  const [stores, ...parts] = all;
  return (
    <button
      type="button"
      class="rz-ek-planzeile"
      aria-label={tr("listPlanLineLabel", { line: all.join(" · ") })}
      onClick={p.onOpen}
    >
      <span>
        {stores} ·
        {parts.map((t, i) => (
          <Fragment key={i}>
            {" "}
            <span class="rz-ek-planzeile-teil">{i < parts.length - 1 ? `${t} ·` : t}</span>
          </Fragment>
        ))}
      </span>
      <Icon n="rechts" large={18} />
    </button>
  );
}

/** "12,40 €", with "ca." for an estimate: the one wording of a price that may be a guess (the row, the sheet's stores). */
export const priceWords = (price: number, estimate: boolean): string =>
  estimate ? tr("listPriceEstimate", { price: money(price) }) : money(price);

/** The price of a plan line in words. */
export const priceText = (l: LineView): string => priceWords(l.price, isEstimate(l));

/** The one small word under a price in a row: "Offer". Everything else about a price (earlier price, old price, app only, the AI's doubt) is in the sheet a tap on the price opens. */
export const mark = (l: LineView): string => (l.offer ? tr("shopPlanOffer") : "");

/** The estimate of an item the plan does not buy (#732): a reference price reads as on the plan page ("≈ 1,29 €", "Richtpreis (Aldi Nord)"), another one "ca." with its source. */
export function standInWords(s: StandIn): { text: string; small: string } {
  if (s.source === "reference")
    return {
      text: tr("shopRefPrice", { sum: money(s.price) }),
      small: s.from ? tr("shopRefSource", { chain: s.from }) : tr("listStandInReference"),
    };
  const small =
    s.source === "usual"
      ? tr("listStandInUsual")
      : tr(s.source === "substitute" ? "listStandInSubstitute" : "listStandInElsewhere", { store: s.from ?? "" });
  return { text: priceWords(s.price, true), small };
}

/** The price of a row: a button that opens the sheet ("ca." for an estimate); a row the plan merged into another line says so instead; an item without any price shows none. */
function RowPrice(p: { item: StoreItem; onOpen: () => void }) {
  const { line, row, standIn, included } = p.item;
  // An item without any price shows none; a tap on the small store sign opens the sheet where the store is chosen (#659), if the plan knows the item.
  if (!line && !standIn)
    return p.item.item === undefined ? null : (
      <button type="button" class="rz-ek-preis" aria-label={tr("listBuyAtRow", { item: row.name })} onClick={p.onOpen}>
        <Icon n="wagen" large={18} />
      </button>
    );
  if (included) return <span class="rz-leise rz-ek-preis-drin">{tr("listPriceIncluded")}</span>;
  const { text, small } = line ? { text: priceText(line), small: mark(line) } : standInWords(standIn!);
  return (
    <button
      type="button"
      class="rz-ek-preis"
      aria-label={tr("listPriceDetails", { item: row.name, price: small ? `${text}, ${small}` : text })}
      onClick={p.onOpen}
    >
      <span>{text}</span>
      {small && <small class={line ? "angebot" : undefined}>{small}</small>}
    </button>
  );
}

function Heading(p: {
  children: ComponentChildren;
  sum?: number;
  estimated?: boolean;
  count?: SumCount;
  seen?: string;
  store?: string;
}) {
  return (
    <>
      <div class="rz-ek-laden-kopf">
        <h2 class="rz-ek-laden-titel" data-store={p.store} tabIndex={p.store ? -1 : undefined}>
          {p.children}
        </h2>
        {p.sum !== undefined && <span class="rz-ek-laden-summe">{sumText(p.sum, !!p.estimated, p.count)}</span>}
      </div>
      {p.seen && <p class="rz-leise rz-ek-laden-stand">{tr("listAsOf", { date: shortDate(p.seen) })}</p>}
    </>
  );
}

/** The sections of the list by store. `row` draws a row with its price (the page's own row: checking off, details and removing work as in the other sorts). */
export function StoreRows(p: {
  by: ByStore;
  row: (r: ShoppingRow, price?: ComponentChildren, item?: number) => JSX.Element;
  onPrice: (store: string, item: StoreItem) => void;
}) {
  return (
    <>
      {p.by.sections.map((s) => (
        <section key={s.store} class="rz-ek-gruppe">
          <Heading sum={s.sum} estimated={s.estimated} count={s.count} seen={oldestSeen(s.items)} store={s.store}>
            {s.store}
          </Heading>
          <ul class="rz-ek-liste">
            {s.items.map((i) => p.row(i.row, <RowPrice item={i} onOpen={() => p.onPrice(s.store, i)} />, i.item))}
          </ul>
        </section>
      ))}
      {p.by.noStore.items.length > 0 && (
        <section class="rz-ek-gruppe">
          <Heading sum={p.by.noStore.sum} estimated={p.by.noStore.estimated} count={p.by.noStore.count}>
            {tr("listNoStore")}
          </Heading>
          <ul class="rz-ek-liste">
            {p.by.noStore.items.map((i) => p.row(i.row, <RowPrice item={i} onOpen={() => p.onPrice("", i)} />, i.item))}
          </ul>
        </section>
      )}
    </>
  );
}
