// English interface strings of the shopping list by store (#646); added to src/strings/en.ts by src/i18n.ts.
import type { listPlanDe } from "./listPlanDe";

export const listPlanEn: Record<keyof typeof listPlanDe, string> = {
  shoppingSortStore: "By store",
  shoppingSortStoreName: "By store and price",
  listPlanLine: "Plan: {stores}",
  listPlanLineNoStore: "Plan: no store",
  listPlanLineCount: "{priced} of {open} with a price",
  listNoStore: "No store",
  listStandInReference: "reference price",
  listPlanLineTravel: "incl. {sum} travel",
  listPlanLineStores: "incl. {sum} for extra stores",
  listPlanLineBoth: "incl. {sum} travel and extra stores",
  listPlanLineLabel: "Open shopping plan. {line}",
  listPriceEstimate: "approx. {price}",
  listStandInElsewhere: "price at {store}",
  listStandInSubstitute: "substitute at {store}",
  listStandInUsual: "usual price",
  listPriceIncluded: "included in the price",
  listPriceDetails: "Price of {item}: {price}. Show details and choose the store",
  listAsOf: "as of {date}",
  listSheetTitle: "Price at {store}",
  listSheetNoPriceText: "No store in the plan has a price for it.",
  listSheetNoPriceAnywhere: "No price is known for this item.",
  listBuyAtHint: "Choose the store",
  listBuyAtRow: "Choose the store for {item}",
};
