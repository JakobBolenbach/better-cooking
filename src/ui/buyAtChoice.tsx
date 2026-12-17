// The "Buy at" choice of the price sheet (#659, #673): a quiet list of buttons, "Automatic" first (with the store the plan buys the item at), then the stores of the plan, then the other used
// stores, folded under "More stores" when there are many. A tap carries the choice out at once, so these are buttons that say which one is chosen now (`aria-pressed`), not radios; every
// one is in the tab order. A row says the store and the item's price there (the usable price the plan is made from; "no price" where there is none); the one chosen carries a tick as well
// as the accent, so colour is not the only sign. One component for the shopping list and the plan page. Part of the UI (Preact).
import { tr } from "../i18n";
import { priceWords } from "./shoppingByStore";
import { Disclosure } from "./disclosure";
import { Icon } from "./icons";
import type { BuyAt } from "./buyAt";

/** More used stores than this are folded under "More stores" (a phone has no room for a long list). */
const FOLD_OVER = 4;

function Row(p: { label: string; extra?: string; note?: string; price?: string; on: boolean; pick: () => void }) {
  return (
    <button type="button" aria-pressed={p.on} class={`rz-kaufen-zeile${p.on ? " an" : ""}`} onClick={p.pick}>
      <span class="rz-kaufen-haken" aria-hidden="true">
        {p.on && <Icon n="haken" large={18} />}
      </span>
      <span class="rz-kaufen-name">
        {p.label}
        {p.extra && <span class="rz-leise"> · {p.extra}</span>}
        {p.note && <span class="rz-leise rz-kaufen-zusatz">{p.note}</span>}
      </span>
      {p.price && <span class="rz-kaufen-preis">{p.price}</span>}
    </button>
  );
}

export function BuyAtChoice({ buy }: { buy: BuyAt }) {
  const fold = buy.others.length > FOLD_OVER;
  const byHand = buy.current !== undefined;
  const inFold = fold && byHand && buy.others.includes(buy.current as string);
  const priceOf = (store: string): string => {
    const p = buy.prices[store];
    return p ? priceWords(p.price, !!p.estimate) : tr("shopBuyNoPrice");
  };
  const store = (name: string) => (
    <Row
      key={name}
      label={name}
      price={priceOf(name)}
      {...(buy.over[name] ? { note: buy.over[name] } : {})}
      on={name === buy.current}
      pick={() => buy.pick(name)}
    />
  );
  const auto = buy.auto;
  return (
    <div class="rz-kaufen">
      <span class="rz-raster-titel rz-kaufen-titel" id="rz-kaufen-titel">
        {tr("shopBuyAt")}
      </span>
      <div class="rz-kaufen-liste" role="group" aria-labelledby="rz-kaufen-titel">
        <Row
          label={tr("shopBuyAuto")}
          {...(auto ? { extra: auto.noPrice ? tr("shopBuyAutoNoPrice", { store: auto.store }) : auto.store } : {})}
          {...(auto && !auto.noPrice && buy.prices[auto.store] ? { price: priceOf(auto.store) } : {})}
          on={!byHand}
          pick={() => buy.pick(undefined)}
        />
        {buy.stops.map(store)}
        {!fold && buy.others.map(store)}
      </div>
      {fold && (
        <Disclosure
          class="rz-kaufen-mehr"
          closedLabel={tr("shopBuyMore")}
          openLabel={tr("shopBuyLess")}
          startOpen={inFold}
        >
          <div class="rz-kaufen-liste" role="group" aria-label={tr("shopBuyMore")}>
            {buy.others.map(store)}
          </div>
        </Disclosure>
      )}
      <p class="rz-leise rz-kaufen-hinweis">{tr("shopBuyKeeps")}</p>
    </div>
  );
}
