// The choice of the own AI for the browser preview (?kis=1|2|3, ADR 0022): the same pure rule as the plugin
// (src/aiChoice.ts), over fake AIs. &kis=2: Gemini and Anthropic, both ready; &kis=3 adds a Gemini model without a key (not
// offered); &kinur=1 leaves one ready (the fixed line "with: X"). &kibild=nein: the default (Gemini) has a model for text
// only, so the receipt pictures take the next one and say why; &kibild=unsicher: the second AI may not take pictures
// ("not sure"); &kibild=ohnekey: the default has no key here and the second AI is for text only; &kibild=keine: no AI takes pictures (the receipt box keeps its message). The choice is kept in memory only.
import { pickFor, type AiInfo, type AiKind } from "../src/aiChoice";
import type { VisionInfo } from "../src/receiptsAi";
import type { AiChoiceApi } from "../src/ui/aiPicker";

type Pictures = string | null;

const NAMES: Record<string, { provider: string; model: string }> = {
  main: { provider: "Google Gemini", model: "gemini-3.5-flash-lite" },
  ab12cd34: { provider: "Anthropic", model: "claude-sonnet" },
  cd34ef56: { provider: "Google Gemini", model: "gemini-pro" },
};

function ais(count: number, onlyOne: boolean, pictures: Pictures): AiInfo[] {
  const no = pictures === "keine";
  return (
    [
      {
        id: "main",
        label: "Google Gemini",
        ready: pictures !== "ohnekey",
        vision: no || pictures === "nein" ? "no" : "yes",
      },
      {
        id: "ab12cd34",
        label: "Anthropic",
        ready: !onlyOne,
        vision: no || pictures === "ohnekey" ? "no" : pictures === "unsicher" ? "unknown" : "yes",
      },
      { id: "cd34ef56", label: "Google Gemini (gemini-pro)", ready: false, vision: "yes" },
    ] satisfies AiInfo[]
  ).slice(0, count);
}

/** The choice per kind of action, kept in memory. */
export function previewAiChoice(count: number, onlyOne: boolean, pictures: Pictures = null) {
  if (count < 1) return undefined;
  const all = ais(count, onlyOne, pictures);
  const kept: Partial<Record<AiKind, string>> = {};
  return (kind: AiKind): AiChoiceApi => ({
    read: () => pickFor(kind, all, "main", kept[kind]),
    choose: (id) => void (kept[kind] = id),
  });
}

/** The choice of the receipt pictures and what the box says before the click for the AI `id` (as `visionInfo` in the plugin). */
export function previewReceiptAi(count: number, onlyOne: boolean, pictures: Pictures = null) {
  const choice = previewAiChoice(count, onlyOne, pictures)?.("receipt");
  if (!choice) return undefined;
  const all = ais(count, onlyOne, pictures);
  return {
    choice,
    info: (id: string | undefined): VisionInfo => {
      const a = all.find((x) => x.id === (id ?? "main"));
      const state = !a?.ready ? "none" : a.vision === "no" ? "no-images" : "ready";
      return { ...NAMES[a?.id ?? "main"], state, unsure: a?.vision === "unknown" };
    },
  };
}
