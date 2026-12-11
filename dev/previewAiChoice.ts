// The choice of the own AI for the browser preview (?kis=1|2|3, ADR 0022): the same pure rule as the plugin
// (src/aiChoice.ts), over fake AIs. &kis=2: Gemini and Anthropic, both ready; &kis=3 adds a Gemini model without a key (not
// offered); &kinur=1 leaves one ready (the fixed line "with: X"). The choice is kept in memory only.
import { pickFor, type AiInfo, type AiKind } from "../src/aiChoice";
import type { AiChoiceApi } from "../src/ui/aiPicker";

export function previewAiChoice(count: number, onlyOne: boolean): ((kind: AiKind) => AiChoiceApi) | undefined {
  if (count < 1) return undefined;
  const all = (
    [
      { id: "main", label: "Google Gemini", ready: true, vision: "yes" },
      { id: "ab12cd34", label: "Anthropic", ready: !onlyOne, vision: "yes" },
      { id: "cd34ef56", label: "Google Gemini (gemini-pro)", ready: false, vision: "yes" },
    ] satisfies AiInfo[]
  ).slice(0, count);
  const kept: Partial<Record<AiKind, string>> = {};
  return (kind) => ({
    read: () => pickFor(kind, all, "main", kept[kind]),
    choose: (id) => void (kept[kind] = id),
  });
}
