// English strings of the choice of the own AI at an action (ADR 0022 decision 2).
import type { aiPickDe } from "./aiPickDe";

export const aiPickEn: Record<keyof typeof aiPickDe, string> = {
  aiPickWith: "with:",
  aiPickTranslate: "With which AI to translate?",
  aiPickRead: "With which AI to read?",
  aiPickReceipt: "With which AI to read the receipt?",
  aiPickCook: "With which AI to read and suggest?",
  aiPickSuggest: "With which AI to suggest?",
  aiPickGone: "The chosen AI {name} is no longer ready on this device. Choose another or check the settings.",
  aiPickGoneNoName: "The chosen AI no longer exists or is not ready on this device. Choose another.",
  aiPickUnsure: "not sure",
  aiPickNotReady: "Your default AI {name} is not ready on this device.",
  aiPickNoVision: "Your default AI {name} cannot read pictures.",
};
