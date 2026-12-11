// Every place that starts a request to the user's own AI has a kind of action (ADR 0022 decision 2, consequences): the kind
// says which choice the action takes (import, translate, cook, receipt) or that it has none (the connection test of the
// settings, which tests the AI of its row). A new call without an entry here fails this test: give the action a kind and a
// picker (src/aiChoice.ts, src/ui/aiPicker.tsx) or say here why it has none.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_KINDS, type AiKind } from "../src/aiChoice";

/** The calls that send, or lead to, a request to the own AI: the request builders, the senders in src/aiImport.ts and the actions on top of them. */
const SENDERS = [
  "aiRequest",
  "imageRequest",
  "ask",
  "importWithAi",
  "recipeWithAi",
  "translateWithAi",
  "haveWithAi",
  "suggestWithAi",
  "saveIdeaWithAi",
  "startAiPicture",
  "chooseCover",
  "askWithStrips",
  "testConnection",
  "testRequest",
] as const;

type Kind = AiKind | "none";

/** `ask` is a common word: only the one of src/aiImport.ts counts. */
const ONLY_IN: Partial<Record<(typeof SENDERS)[number], string>> = { ask: "src/aiImport.ts" };

/** `file#declaration#call` of every call site, and the kind of action it belongs to. */
const ACTIONS: Record<string, Kind> = {
  // The request itself: one path for all actions of src/aiImport.ts; the kind is the one of the action that calls `ask`.
  "src/aiImport.ts#ask#aiRequest": "none",
  "src/aiImport.ts#importWithAi#recipeWithAi": "import",
  "src/aiImport.ts#recipeWithAi#ask": "import",
  "src/aiImport.ts#testConnection#testRequest": "none",
  "src/aiImport.ts#translateWithAi#ask": "translate",
  "src/aiImport.ts#haveWithAi#ask": "cook",
  "src/aiImport.ts#suggestWithAi#ask": "cook",
  "src/aiImport.ts#saveIdeaWithAi#ask": "cook",
  "src/aiImport.ts#saveIdeaWithAi#startAiPicture": "cook",
  "src/aiImport.ts#saveIdeaWithAi#chooseCover": "cook",
  "src/ideaCover.ts#startAiPicture#imageRequest": "cook",
  // The connection test of the settings and the first-start guide tests the AI of its row: no choice.
  "src/aiTest.ts#testRequest#aiRequest": "none",
  "src/aiService.ts#AiService#testConnection": "none",
  // Where the actions start.
  "src/aiService.ts#AiService#haveWithAi": "cook",
  "src/aiService.ts#AiService#suggestWithAi": "cook",
  "src/recipeImport.ts#translateRecipe#translateWithAi": "translate",
  "src/recipeImport.ts#saveIdea#saveIdeaWithAi": "cook",
  "src/recipeImport.ts#importRecipe#importWithAi": "import",
  "src/socialImport.ts#recipeFromPost#recipeWithAi": "import",
  "src/refetchService.ts#Refetcher#recipeWithAi": "import",
  "src/feedbackService.ts#freshWithFeedback#recipeWithAi": "import",
  "src/receiptVision.ts#askWithStrips#aiRequest": "receipt",
  "src/receiptVision.ts#receiptVision#askWithStrips": "receipt",
};

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );

/** Every call of a sender in `src/`, as `file#declaration#call`: the declaration is the top-level function or class it stands in. */
function callSites(): string[] {
  const found = new Set<string>();
  const call = new RegExp(`(?<![.\\w])(${SENDERS.join("|")})\\(`, "g");
  for (const file of files("src")) {
    let where = "";
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const top = /^(?:export )?(?:default )?(?:async )?(?:function|class|const) (\w+)/.exec(line);
      if (top) where = top[1];
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
      for (const m of line.matchAll(call)) {
        const only = ONLY_IN[m[1] as (typeof SENDERS)[number]];
        if (only && only !== file) continue;
        // The declaration of the function itself is no call.
        if (new RegExp(`function ${m[1]}\\(`).test(line)) continue;
        found.add(`${file.split("\\").join("/")}#${where}#${m[1]}`);
      }
    }
  }
  return [...found].sort();
}

describe("the actions that start a request to the own AI", () => {
  it("each has a kind: no call site is missing in the list and none is left over", () => {
    expect(callSites()).toEqual(Object.keys(ACTIONS).sort());
  });

  it("only uses kinds that exist, and every kind has an action", () => {
    const kinds = new Set(Object.values(ACTIONS));
    for (const k of kinds) expect(k === "none" || AI_KINDS.includes(k)).toBe(true);
    for (const k of AI_KINDS) expect(kinds.has(k)).toBe(true);
  });
});
