// The store sections of the short page "Shopping plan" (#647): a heading with the subtotal and "Stand <date>", the stop, and one compact row per line (name, price,
// the small mark "Offer", as on the shopping list by store). A tap on a row opens the price sheet (src/ui/priceSheet.tsx) with the
// details and "Buy at". Display only. Part of the UI from src/ui/shopPlanPage.tsx (Preact).
import { tr } from "../i18n";
import { sumText } from "../shopPlanAdvice";
import { oldestSeenOf, storeSums, type SumParts } from "../shoppingByStore";
import type { LineView, PlanView, StoreView } from "../shopPlanView";
import { mark, priceText } from "./shoppingByStore";
import { shortDate } from "./shopPlanParts";
import { legText } from "./shopPlanRoute";

/** "Fix it" of a store that is not on the route: the Stores page at the row of its chain. */
export type FixStore = (chain: string) => void;

/** The plan line a sheet is about (the store and the planner's item). */
export type OpenLine = (store: string, item: number) => void;

function Row({ line, store, onOpen }: { line: LineView; store: string; onOpen?: OpenLine }) {
  const text = priceText(line);
  const small = mark(line);
  const body = (
    <>
      <span class="rz-sp-name">{line.title}</span>
      <span class="rz-sp-preis">
        <span>{text}</span>
        {small && <small class="angebot">{small}</small>}
      </span>
    </>
  );
  const item = line.item;
  return (
    <li class="rz-sp-zeile rz-sp-reihe-zeile">
      {onOpen && item !== undefined ? (
        <button
          type="button"
          class="rz-sp-reihe"
          data-sp-row
          data-parts={line.parts ? "" : undefined}
          aria-label={tr("listPriceDetails", { item: line.title, price: text })}
          onClick={() => onOpen(store, item)}
        >
          {body}
        </button>
      ) : (
        <span class="rz-sp-reihe">{body}</span>
      )}
    </li>
  );
}

type SectionProps = { onOpen?: OpenLine; onFix?: FixStore };

function StoreSection({ store, sum, onOpen, onFix }: SectionProps & { store: StoreView; sum?: SumParts }) {
  const seen = oldestSeenOf(store.lines);
  const chain = store.offRoute ? store.chain : undefined;
  return (
    <section class="rz-sp-laden">
      <div class="rz-ek-laden-kopf">
        <h2
          class="rz-sp-kopf rz-ek-laden-titel"
          data-sp-laden={store.n || undefined}
          data-store={store.name}
          tabIndex={-1}
        >
          {store.n
            ? tr("shopPlanBuyAtN", { n: store.n, store: store.name })
            : tr("shopPlanBuyAt", { store: store.name })}
        </h2>
        {store.lines.length > 0 && !store.nothingToBuy && (
          <span class="rz-ek-laden-summe">{sumText(store.sum, !!sum?.estimated, sum?.count)}</span>
        )}
      </div>
      {seen && <p class="rz-leise rz-ek-laden-stand">{tr("listAsOf", { date: shortDate(seen) })}</p>}
      {store.stop && (
        <p class="rz-leise rz-sp-halt">
          {[store.stop.name, store.stop.address, store.leg ? legText(store.leg) : ""].filter(Boolean).join(" · ")}
        </p>
      )}
      {store.priceMarket && store.stop && (
        <p class="rz-leise rz-sp-halt">{tr("shopPlanMarketNote", { market: store.priceMarket })}</p>
      )}
      {store.offRoute && (
        <p class="rz-leise rz-sp-halt">
          {tr("shopRouteOffMark")}
          {onFix && chain && (
            <>
              {" "}
              <button type="button" class="rz-link rz-sp-fix" data-sp-fix={chain} onClick={() => onFix(chain)}>
                {tr("shopRouteOffFix")}
              </button>
            </>
          )}
        </p>
      )}
      {store.known && (
        <p class="rz-leise rz-sp-bekannt">{tr("shopPlanKnown", { known: store.known.known, total: store.known.of })}</p>
      )}
      {store.nothingToBuy ? (
        <p class="rz-leise">{tr("shopPlanNothingHere")}</p>
      ) : store.lines.length === 0 ? (
        // A store the user chose for items that have no price there (#659): the plan goes there, nothing is priced.
        <p class="rz-leise">{tr("shopPlanPinnedOnly")}</p>
      ) : (
        <ul class="rz-sp-liste">
          {store.lines.map((l, i) => (
            <Row key={i} line={l} store={store.name} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function StoreSections({
  view,
  ...p
}: SectionProps & { view: Pick<PlanView, "stores" | "pins" | "itemNames"> }) {
  const sums = storeSums(view);
  return (
    <>
      {view.stores.map((s) => (
        <StoreSection key={s.name} store={s} sum={sums.get(s.name)} {...p} />
      ))}
    </>
  );
}
