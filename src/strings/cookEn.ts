// English interface strings of "What can I cook?" (#198); added to src/strings/en.ts by src/i18n.ts.
import type { cookDe } from "./cookDe";

export const cookEn: Record<keyof typeof cookDe, string> = {
  pageCook: "What can I cook?",
  cookIntro: "Type what you have at the moment. You see which of your recipes fit and what is missing for them.",
  cookField: "What I have",
  cookPlaceholder: "e.g. tomatoes, onions, pasta, cream",
  cookBasics: "Salt, pepper, water and oil are taken as there. Everything stays on this device.",
  cookNone: "None of your recipes uses any of it. Check the spelling, or use the name your recipes use.",
  cookFoundOne: "1 recipe fits",
  cookFoundMany: "{n} recipes fit",
  cookFoundMore: "{n} recipes fit, the first {shown} are shown",
  cookHave: "{have} of {need} ingredients there",
  cookHaveOne: "{have} of 1 ingredient there",
  cookAll: "All there",
  cookMissing: "Missing: {list}",
  cookShop: "Put what is missing on the shopping list",
  cookShopped: "On the shopping list",
  cookShoppedSaid: "What is missing for “{title}” is on the shopping list now.",
};
