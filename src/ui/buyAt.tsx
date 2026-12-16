// "Buy at" in the price sheet (#659): the stores of the plan first, then the other used stores of the Stores note, and "As the plan" for the way back. A tap writes the choice (the pin of the
// item to the store, src/itemStorePins.ts) and closes the sheet; the plan is worked out again with it. Part of the UI (Preact); the lists are made by `buyAtOf` from the plan view.
import { tr } from "../i18n";
import type { PlanView } from "../shopPlanView";

/** What the sheet of one item offers: the stores in the order to show them, the store chosen now (none: the plan decides) and the write. */
export interface BuyAt {
  stops: string[];
  others: string[];
  current?: string;
  /** A store, or none for "As the plan". */
  pick: (store: string | undefined) => void;
}

/** The choice of an item: the stops of the plan (where it buys something, or where an item was chosen), then every other used store. */
export function buyAtOf(
  view: PlanView,
  item: number,
  write: ((item: string, store: string | null, was?: string) => void) | undefined,
): BuyAt | undefined {
  const name = view.itemNames[item];
  if (!write || name === undefined) return undefined;
  const current = view.pins[item];
  return {
    stops: view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name),
    others: [...view.stores.filter((s) => s.nothingToBuy).map((s) => s.name), ...view.otherStores],
    ...(current ? { current } : {}),
    pick: (store) => write(name, store ?? null, current),
  };
}

export function BuyAtChoice({ buy }: { buy: BuyAt }) {
  const same = (a: string) => a === buy.current;
  return (
    <div class="rz-sp-text rz-preis-kaufen" role="group" aria-label={tr("shopBuyAt")}>
      <span class="rz-sp-name">{tr("shopBuyAt")}</span>
      <span class="rz-sp-wahlzeile">
        {[...buy.stops, ...buy.others].map((store) => (
          <button
            key={store}
            type="button"
            class="rz-knopf rz-knopf-klein"
            aria-pressed={same(store)}
            onClick={() => buy.pick(store)}
          >
            {store}
          </button>
        ))}
        <button
          type="button"
          class="rz-knopf rz-knopf-klein"
          aria-pressed={buy.current === undefined}
          onClick={() => buy.pick(undefined)}
        >
          {tr("shopBuyAsPlan")}
        </button>
      </span>
    </div>
  );
}
