// English interface strings of the shopping list by store (#646); added to src/strings/en.ts by src/i18n.ts.
import type { listPlanDe } from "./listPlanDe";

export const listPlanEn: Record<keyof typeof listPlanDe, string> = {
  shoppingSortStore: "By store",
  shoppingSortStoreName: "By store and price",
  listPlanLine: "Plan: {stores} · {sum} · {priced} of {open} with a price",
  listPlanLineEstimate: "Plan: {stores} · approx. {sum} · {priced} of {open} with a price",
  listPlanLineLabel: "Open shopping plan. {line}",
  listNoPrice: "No price",
  listNoPriceHint: "No store of the plan has a price for these.",
  listPriceEstimate: "approx. {price}",
  listPriceIncluded: "included in the price",
  listPriceDetails: "Price of {item}: {price}. Show details",
  listPriceDetailsChoose: "Price of {item}: {price}. Show details and choose product",
  listPriceOld: "old price",
  listAsOf: "as of {date}",
  listSheetTitle: "Price at {store}",
};
