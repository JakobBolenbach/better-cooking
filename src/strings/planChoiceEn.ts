// English interface strings of the stores chosen by hand on the plan page and in the price sheet (#690); added to src/strings/en.ts by src/i18n.ts.
import type { planChoiceDe } from "./planChoiceDe";

export const planChoiceEn: Record<keyof typeof planChoiceDe, string> = {
  shopChoiceWhy: "{store} is in the plan because you want to buy {items} there.",
  shopChoiceItemsMore: "{item} and {n} more",
  shopChoiceExtra: "That makes the way about {km} km and {min}–{max} min longer.",
  shopChoiceExtraAll: "Together these choices make the way about {km} km and {min}–{max} min longer.",
  shopChoiceUndo: "Back to Automatic",
  shopChoiceUndoLabel: "{what}: back to Automatic",
  shopChoiceDeadTitle:
    "These choices have no effect because the store cannot be used (no store in reach, or switched off):",
  shopChoiceDeadRow: "{item} at {store}",
  shopSheetNoPriceAt: "No price at {store}.",
  shopSheetCheapest: "{store} would have {price}.",
  shopAdviceNoPrices: "No prices yet: the plan only estimates. Shopping at {stores}.",
};
