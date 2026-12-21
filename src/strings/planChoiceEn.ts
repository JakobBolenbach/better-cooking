// English interface strings of the stores chosen by hand on the plan page and in the price sheet (#690); added to src/strings/en.ts by src/i18n.ts.
import type { planChoiceDe } from "./planChoiceDe";

export const planChoiceEn: Record<keyof typeof planChoiceDe, string> = {
  shopChoiceWhy: "{store} is in the plan because you want to buy {items} there.",
  shopChoiceItemsMore: "{item} and {n} more",
  shopChoiceExtra: "That makes {parts}.",
  shopChoiceExtraAll: "Together these store choices make {parts}.",
  shopChoiceExtraWay: "the way about {km} km and {min}–{max} min longer",
  shopChoiceExtraCost: "the shopping about {sum} dearer",
  shopChoiceUndoWhat: "{what} back to Automatic",
  shopChoiceDeadOne: "1 store choice has no effect",
  shopChoiceDeadMany: "{n} store choices have no effect",
  shopChoiceDeadRow: "{store}: {items}, {why}",
  shopChoiceDeadUnknown: "no store and no chain of that name",
  shopChoiceDeadNoStore: "no store of this chain in your Stores note",
  shopChoiceDeadOutside: "all stores of this chain are outside the radius",
  shopChoiceDeadOff: "all stores of this chain are set to no",
  shopChoiceDeadFailed: "the store search failed and the region rule excludes the chain",
  shopChoiceDeadOther: "no usable store",
  shopChoiceDeadMenu: "More actions for {store}",
  shopChoiceDeadOn: "Switch {store} on",
  shopSheetNoPriceAt: "No price at {store}.",
  shopSheetCheapest: "{store} would have {price}.",
  shopAdviceNoPrices: "The plan knows no prices for your list yet and only estimates.",
  shopAdviceNoPricesAt: "No prices at {stores}, the plan estimates there.",
  shopAdvicePinnedNeutral: "You chose stores for single items.",
};
