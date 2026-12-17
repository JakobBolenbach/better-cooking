// What the price sheet of an item knows about every used store (#673): the price the plan itself can use there (the same lookup the plan is made from, `priceLookup`), whether it is an
// estimate, and the stores where the user's own choice of a product (`yes` or `no` in the Stores note, src/productChoices.ts) applies to the item. Pure, no Obsidian.
// Tested in tests/shopPlanStorePrices.test.ts.
import { needConverted } from "./shopPlanBuild";
import type { Prices } from "./shopPlanMissing";
import type { PlanInput } from "./shopPlanItems";
import { hasChoices } from "./productChoices";
import { isSubstitutePrice } from "./shopPrices";
import { isEstimate } from "./shoppingByStore";

/** The usable price of an item at a store; `estimate` when it is shown with "ca." (a substitute product, a guess from piece weights, a conversion). */
export interface StorePrice {
  price: number;
  estimate?: true;
}

/** Per item (its place in the plan's items) the usable price per store name; a store without a usable price is not there. */
export function storePricesOf(input: PlanInput, prices: Prices): Record<number, Record<string, StorePrice>> {
  return Object.fromEntries(
    input.items.map((it, i) => {
      const known = prices(it);
      const per = input.stores.flatMap((st) => {
        const p = known.get(st.id);
        if (!p) return [];
        const estimate = isEstimate({
          substitute: isSubstitutePrice(p),
          estimated: p.estimated,
          estimatedAll: p.pieces,
          unchecked: p.unchecked,
          converted: needConverted(p, it),
        });
        return [[st.name, { price: p.price, ...(estimate ? { estimate: true as const } : {}) }] as const];
      });
      return [i, Object.fromEntries(per)];
    }),
  );
}

/** Per item the stores where a `yes` or `no` of the user applies to it (the choices of the AI are not the user's). Only items that have one are there. */
export function ownChoicesOf(input: PlanInput): Record<number, string[]> {
  const own = input.choices.filter((c) => c.choice === "yes" || c.choice === "no");
  if (own.length === 0) return {};
  return Object.fromEntries(
    input.items.flatMap((it, i) => {
      const at = input.stores.filter((st) => hasChoices(own, it.name, st.name)).map((st) => st.name);
      return at.length ? [[i, at] as const] : [];
    }),
  );
}
