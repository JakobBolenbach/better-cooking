// English interface strings of "What can I cook?" (#198); added to src/strings/en.ts by src/i18n.ts.
import type { cookDe } from "./cookDe";

export const cookEn: Record<keyof typeof cookDe, string> = {
  pageCook: "What can I cook?",
  cookIntro: "Type what you have at the moment. You see which of your recipes fit and what is missing for them.",
  cookField: "What I have",
  cookPlaceholder: "e.g. tomatoes, onions, pasta, cream",
  cookBasics: "Salt, pepper, water and oil are taken as there. Everything stays on this device.",
  cookNone:
    "None of your recipes uses any of it. Try more general words, such as “flour” instead of “wholemeal spelt flour”.",
  cookFoundOne: "1 recipe fits",
  cookFoundMany: "{n} recipes fit",
  cookHave: "{have} of {need} ingredients there",
  cookAll: "All there",
  cookMissing: "Missing: {list}",
  cookShop: "Put what is missing on the shopping list",
  cookShopped: "On the shopping list",
};
