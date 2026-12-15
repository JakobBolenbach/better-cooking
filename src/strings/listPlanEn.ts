// English interface strings of the shopping list by store (#646); added to src/strings/en.ts by src/i18n.ts.
import type { listPlanDe } from "./listPlanDe";

export const listPlanEn: Record<keyof typeof listPlanDe, string> = {
  shoppingSortStore: "By store",
  shoppingSortStoreName: "By store and price",
  listPlanLine: "Plan: {stores} · approx. {sum} · {priced} of {open} with price",
  listPlanLineLabel: "Open shopping plan. {line}",
  listNoPrice: "No price",
  listNoPriceHint: "No store of the plan has a price for these.",
  listPriceEstimate: "approx. {price}",
  listPriceIncluded: "included in the price",
  listPriceDetails: "Price of {item}: {price}. Details and choose product",
  listSheetTitle: "Price at {store}",
  listSheetClose: "Done",
};
