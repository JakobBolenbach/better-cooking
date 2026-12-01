// Parts of the page "Shopping plan" (#238, ADR 0012): the store sections, the total and the notes under the plan. Display only.
// Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { formatEuro } from "../storesView";
import { formatDate, locale, tr } from "../i18n";
import type { HintView, LineView, MissingView, PlanView, StoreView } from "../shopPlanView";

const money = (n: number): string => formatEuro(n, locale());

/** What is worth knowing about a price: brand, offer with its end, app only, an old price with the day it was seen. */
function lineFacts(l: LineView): string {
  return [
    l.brand,
    l.until ? tr("priceOfferUntil", { date: formatDate(l.until) }) : l.offer ? tr("shopPlanOffer") : "",
    l.appOnly ? tr("priceApp") : "",
    l.old && l.oldSeen ? tr("shopPlanOld", { date: formatDate(l.oldSeen) }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function StoreSection({ store }: { store: StoreView }) {
  return (
    <section class="rz-sp-laden">
      <h2 class="rz-sp-kopf">{tr("shopPlanBuyAt", { store: store.name })}</h2>
      {store.nothingToBuy ? (
        <p class="rz-leise">{tr("shopPlanNothingHere")}</p>
      ) : (
        <ul class="rz-sp-liste">
          {store.lines.map((l, i) => (
            <li key={i} class="rz-sp-zeile">
              <span class="rz-sp-text">
                <span class="rz-sp-name">{l.name}</span>
                {lineFacts(l) && <span class="rz-leise rz-sp-fakten">{lineFacts(l)}</span>}
              </span>
              <span class={l.old ? "rz-sp-preis rz-sp-alt" : "rz-sp-preis"}>{money(l.price)}</span>
            </li>
          ))}
        </ul>
      )}
      {!store.nothingToBuy && <p class="rz-sp-summe">{tr("shopPlanSubtotal", { sum: money(store.sum) })}</p>}
    </section>
  );
}

export function StoreSections({ stores }: { stores: StoreView[] }) {
  return (
    <>
      {stores.map((s) => (
        <StoreSection key={s.name} store={s} />
      ))}
    </>
  );
}

/** Total with its parts (items, extra stores, travel when it counts) and the travel note when it does not. */
export function Total({ view }: { view: PlanView }) {
  const parts = [
    tr("shopPlanTotalItems", { sum: money(view.priceSum) }),
    view.storeCost > 0 ? tr("shopPlanTotalStores", { sum: money(view.storeCost) }) : "",
    view.travelCounted && view.travelCost > 0 ? tr("shopPlanTotalTravel", { sum: money(view.travelCost) }) : "",
  ].filter(Boolean);
  return (
    <section class="rz-sp-gesamt" aria-label={tr("shopPlanTotal", { sum: money(view.total) })}>
      <p class="rz-sp-gesamt-summe">{tr("shopPlanTotal", { sum: money(view.total) })}</p>
      <p class="rz-leise">{parts.join(" · ")}</p>
      {!view.travelCounted && view.noDistance.length > 0 && (
        <p class="rz-leise">{tr("shopPlanNoDistance", { stores: view.noDistance.join(", ") })}</p>
      )}
    </section>
  );
}

function missingText(m: MissingView): string {
  return m.elsewhere
    ? tr("shopPlanMissingElsewhere", { item: m.name, price: money(m.elsewhere.price), store: m.elsewhere.store })
    : tr("shopPlanMissingNone", { item: m.name });
}

export function Missing({ items }: { items: MissingView[] }) {
  if (items.length === 0) return null;
  return (
    <section class="rz-sp-fehlt">
      <h2 class="rz-sp-kopf">{tr("shopPlanMissing")}</h2>
      <ul class="rz-sp-liste">
        {items.map((m, i) => (
          <li key={i} class="rz-sp-zeile">
            {missingText(m)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function detourText(h: HintView): string {
  return [
    tr("shopPlanDetour", { store: h.store, items: h.items.join(", "), costs: money(h.costs) }),
    h.saves !== undefined && h.saves > 0 ? tr("shopPlanDetourSaves", { sum: money(h.saves) }) : "",
    tr("shopPlanDetourDrop"),
  ]
    .filter(Boolean)
    .join(" ");
}

/** Detours, what one more store brings, stores left out and stores without prices. */
export function Notes({ view }: { view: PlanView }) {
  const lines = [
    ...view.hints.map(detourText),
    view.extraStoreSaving !== null && view.extraStoreSaving > 0
      ? tr("shopPlanMoreSaves", { sum: money(view.extraStoreSaving) })
      : "",
    view.coversMissing > 0 ? tr("shopPlanMoreCovers", { n: view.coversMissing }) : "",
    view.leftOut.length ? tr("shopPlanLeftOut", { stores: view.leftOut.join(", ") }) : "",
    view.noPrices.length ? tr("shopPlanNoPrices", { stores: view.noPrices.join(", ") }) : "",
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <ul class="rz-sp-hinweise">
      {lines.map((t, i) => (
        <li key={i} class="rz-hinweis">
          {t}
        </li>
      ))}
    </ul>
  );
}
