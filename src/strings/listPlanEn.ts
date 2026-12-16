// English interface strings of the shopping list by store (#646); added to src/strings/en.ts by src/i18n.ts.
import type { listPlanDe } from "./listPlanDe";

export const listPlanEn: Record<keyof typeof listPlanDe, string> = {
  shoppingSortStore: "By store",
  shoppingSortStoreName: "By store and price",
  listPlanLine: "Plan: {stores} · {sum} · {priced} of {open} with a price",
  listPlanLineEstimate: "Plan: {stores} · approx. {sum} · {priced} of {open} with a price",
  listPlanLineLabel: "Open shopping plan. {line}",
  listPriceEstimate: "approx. {price}",
  listPriceIncluded: "included in the price",
  listPriceDetails: "Price of {item}: {price}. Show details",
  listPriceDetailsChoose: "Price of {item}: {price}. Show details and choose product",
  listAsOf: "as of {date}",
  listSheetTitle: "Price at {store}",
  listSheetNoPrice: "{item}",
  listSheetNoPriceText: "No price is known for this item.",
  listBuyAtRow: "Choose the store for {item}",
  shopBuyAt: "Buy at",
  shopBuyAsPlan: "As the plan",
  shopPlanPinnedOnly: "Only items without a price that you chose to buy here.",
};
