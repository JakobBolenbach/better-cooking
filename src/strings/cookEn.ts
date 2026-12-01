// English interface strings of "What can I cook?" (#198); added to src/strings/en.ts by src/i18n.ts.
import type { cookDe } from "./cookDe";

export const cookEn: Record<keyof typeof cookDe, string> = {
  pageCook: "What can I cook?",
  cookIntro:
    "Write or dictate what you have at the moment, best in whole sentences. You see which of your recipes fit and what is missing for them.",
  cookField: "What I have",
  cookPlaceholder: "e.g. I still have some tomatoes, half a pack of spaghetti and cream",
  cookBasics: "Salt, pepper, water and oil are taken as there. Without AI everything stays on this device.",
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
  cookUnderstood: "Understood:",
  cookUnderstoodAi: "Read by your AI:",
  cookUnderstoodNone: "No ingredient understood yet.",
  cookRemove: "Remove {name}",
  cookRemoved: "{name} removed.",
  cookAiRead: "Read with my AI",
  cookAiReading: "AI is reading …",
  cookAiNote: "Sends the text to the AI you set up, when you click.",
  cookAiBad: "The AI's answer was no list of ingredients. Try again.",
  cookAiFailed: "The AI could not be asked. Try again.",
  cookAiDone: "Your AI read {n} ingredients.",
  cookAiNone: "The AI found no ingredient in the text.",
};
