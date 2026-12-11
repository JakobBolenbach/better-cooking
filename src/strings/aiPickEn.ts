// English strings of the choice of the own AI at an action (ADR 0022 decision 2).
import type { aiPickDe } from "./aiPickDe";

export const aiPickEn: Record<keyof typeof aiPickDe, string> = {
  aiPickWith: "with:",
  aiPickName: "With which AI?",
  aiPickUnsure: "not sure",
  aiPickNotReady: "Your default AI {name} is not ready on this device.",
  aiPickNoVision: "Your default AI {name} cannot read pictures.",
};
