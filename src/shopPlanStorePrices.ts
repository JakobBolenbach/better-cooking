// What the price sheet of an item knows about every used store (#673): the price the plan itself can use there (the same lookup the plan is made from, `priceLookup`), whether it is an
// estimate, and whether a line is there because of the user's own `yes` in the Stores note (src/productChoices.ts). Pure, no Obsidian.
// Tested in tests/shopPlanStorePrices.test.ts, tests/shopPlanView.test.ts and tests/shopMixedChoices.test.ts.
import { lineOf } from "./shopPlanBuild";
import { lineView } from "./shopPlanLineView";
import type { PlanLine } from "./shopPlanTypes";
import type { Prices } from "./shopPlanMissing";
import type { PlanInput } from "./shopPlanItems";
import { choiceFor } from "./productChoices";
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
        // The same way as the plan's own line (`lineOf`, `lineView`), so a price is an estimate here exactly when it is on the page ("ca.").
        const estimate = isEstimate(lineView(lineOf(it, p)));
        return [[st.name, { price: p.price, ...(estimate ? { estimate: true as const } : {}) }] as const];
      });
      return [i, Object.fromEntries(per)];
    }),
  );
}

/** Is the product of this line there because of a `yes` of the user in the Stores note (for a mixed buy: any of its parts)? Not for a `no`, the AI's choices, or a `yes` for a product that is not on sale this week (the line is not that product then). */
export function ownYesFor(input: PlanInput, l: PlanLine, store: string): boolean {
  const it = l.item === undefined ? undefined : input.items[l.item];
  if (!it) return false;
  const own = input.choices.filter((c) => c.choice === "yes" || c.choice === "no");
  if (own.length === 0) return false;
  const kind = choiceFor(own, it.name, store);
  const products = l.parts ? l.parts.map((p) => p.product) : [l.product];
  return products.some((t) => t !== undefined && kind(t) === "yes");
}
