// Every place that starts a request to the user's own AI has a kind of action (ADR 0022 decision 2, consequences): the kind
// says which choice the action takes (import, translate, cook, receipt) or that it has none (the connection test of the
// settings, which tests the AI of its row). A new call without an entry here fails this test: give the action a kind and a
// picker (src/aiChoice.ts, src/ui/aiPicker.tsx) or say here why it has none. Calls are counted per function (per method in a
// class), through a namespace (`ai.recipeWithAi(`) and under an alias (`import { recipeWithAi as x }`) too.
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
type Sender = (typeof SENDERS)[number];

type Kind = AiKind | "none";

/** `ask` is a common word: only the one of src/aiImport.ts counts. */
const ONLY_IN: Partial<Record<Sender, string>> = { ask: "src/aiImport.ts" };

/** `file#function#call` (`file#Class.method#call`) of every call site: its kind of action and how many calls there are. */
const ACTIONS: Record<string, { kind: Kind; n: number }> = {
  // The request itself: one path for all actions of src/aiImport.ts; the kind is the one of the action that calls `ask`.
  "src/aiImport.ts#ask#aiRequest": { kind: "none", n: 1 },
  "src/aiImport.ts#importWithAi#recipeWithAi": { kind: "import", n: 1 },
  "src/aiImport.ts#recipeWithAi#ask": { kind: "import", n: 1 },
  "src/aiImport.ts#testConnection#testRequest": { kind: "none", n: 1 },
  "src/aiImport.ts#translateWithAi#ask": { kind: "translate", n: 1 },
  "src/aiImport.ts#haveWithAi#ask": { kind: "cook", n: 1 },
  "src/aiImport.ts#suggestWithAi#ask": { kind: "cook", n: 1 },
  "src/aiImport.ts#saveIdeaWithAi#ask": { kind: "cook", n: 1 },
  "src/aiImport.ts#saveIdeaWithAi#startAiPicture": { kind: "cook", n: 1 },
  "src/aiImport.ts#saveIdeaWithAi#chooseCover": { kind: "cook", n: 1 },
  "src/ideaCover.ts#startAiPicture#imageRequest": { kind: "cook", n: 1 },
  // The connection test of the settings and the first-start guide tests the AI of its row: no choice.
  "src/aiTest.ts#testRequest#aiRequest": { kind: "none", n: 1 },
  "src/aiService.ts#AiService.testAi#testConnection": { kind: "none", n: 1 },
  // Where the actions start.
  "src/aiService.ts#AiService.readHave#haveWithAi": { kind: "cook", n: 1 },
  "src/aiService.ts#AiService.suggestRecipes#suggestWithAi": { kind: "cook", n: 1 },
  "src/recipeImport.ts#translateRecipe#translateWithAi": { kind: "translate", n: 1 },
  "src/recipeImport.ts#saveIdea#saveIdeaWithAi": { kind: "cook", n: 1 },
  "src/recipeImport.ts#importRecipe#importWithAi": { kind: "import", n: 1 },
  "src/socialImport.ts#recipeFromPost#recipeWithAi": { kind: "import", n: 1 },
  "src/refetchService.ts#Refetcher.preview#recipeWithAi": { kind: "import", n: 1 },
  "src/feedbackService.ts#freshWithFeedback#recipeWithAi": { kind: "import", n: 1 },
  "src/receiptVision.ts#askWithStrips#aiRequest": { kind: "receipt", n: 1 },
  "src/receiptVision.ts#receiptVision#askWithStrips": { kind: "receipt", n: 1 },
};

/**
 * The file where the AI of an action is fixed at the click (`target(` of src/aiService.ts), for a file with a sender of a kind
 * that has a choice and no `target(` of its own: its AI comes from there. Any other such file must fix the AI itself.
 */
const RESOLVED_IN: Record<string, string> = {
  "src/aiImport.ts": "src/recipeImport.ts",
  "src/ideaCover.ts": "src/recipeImport.ts",
  "src/socialImport.ts": "src/recipeImport.ts",
  "src/feedbackService.ts": "src/refetchService.ts",
};

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
const read = (file: string) => readFileSync(file, "utf8");

/** The names a sender goes by in a file: its own and the aliases of `import { sender as alias }`. */
function namesIn(text: string): Map<string, Sender> {
  const names = new Map<string, Sender>(SENDERS.map((n) => [n, n]));
  for (const m of text.matchAll(/\b(\w+) as (\w+)\b/g))
    if ((SENDERS as readonly string[]).includes(m[1])) names.set(m[2], m[1] as Sender);
  return names;
}

/** Every call of a sender in `src/`, counted per `file#function#sender`; a call in a class counts for its method. */
function callSites(read_: (file: string) => string = read, list: string[] = files("src")): Map<string, number> {
  const found = new Map<string, number>();
  for (const file of list) {
    const path = file.split("\\").join("/");
    const text = read_(file);
    const names = namesIn(text);
    const call = new RegExp(`(?<![.\\w])(?:\\w+\\.)?(${[...names.keys()].join("|")})\\(`, "g");
    let where = "";
    let cls = "";
    for (const line of text.split("\n")) {
      const top = /^(?:export )?(?:default )?(?:abstract )?class (\w+)/.exec(line);
      if (top) cls = top[1];
      else if (/^\S/.test(line) && !/^[)}\]]/.test(line)) cls = "";
      const decl = /^(?:export )?(?:default )?(?:async )?(?:function|const) (\w+)/.exec(line);
      if (decl) where = decl[1];
      const method = cls
        ? /^ {2}(?:(?:private|public|static|async|readonly) )*(\w+)\s*(?:=\s*(?:async\s*)?\(|\()/.exec(line)
        : null;
      if (top) where = cls;
      else if (method) where = `${cls}.${method[1]}`;
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
      for (const m of line.matchAll(call)) {
        const sender = names.get(m[1])!;
        const only = ONLY_IN[sender];
        if ((only && only !== path) || new RegExp(`function ${m[1]}\\(`).test(line)) continue;
        const key = `${path}#${where}#${sender}`;
        found.set(key, (found.get(key) ?? 0) + 1);
      }
    }
  }
  return found;
}

describe("the actions that start a request to the own AI", () => {
  it("each has a kind: every call site is listed with its number of calls, none is left over", () => {
    const actual = Object.fromEntries([...callSites()].sort());
    const listed: Record<string, number> = Object.fromEntries(
      Object.entries(ACTIONS)
        .map(([k, v]): [string, number] => [k, v.n])
        .sort(),
    );
    expect(actual).toEqual(listed);
  });

  it("only uses kinds that exist, and every kind has an action", () => {
    const kinds = new Set(Object.values(ACTIONS).map((a) => a.kind));
    for (const k of kinds) expect(k === "none" || AI_KINDS.includes(k)).toBe(true);
    for (const k of AI_KINDS) expect(kinds.has(k)).toBe(true);
  });

  it("every file with an action that has a choice fixes the AI at the click, or gets it from a file that does", () => {
    const withChoice = new Set(
      Object.entries(ACTIONS)
        .filter(([, a]) => a.kind !== "none")
        .map(([k]) => k.split("#")[0]),
    );
    const fixes = (file: string) => /\btarget\(/.test(read(file));
    for (const file of withChoice) {
      if (fixes(file)) continue;
      const from = RESOLVED_IN[file];
      expect(from, `${file} neither calls target( nor is listed in RESOLVED_IN`).toBeDefined();
      expect(fixes(from), `${from} must call target(`).toBe(true);
    }
  });

  it("finds calls through a namespace, under an alias and in a method of a class", () => {
    const src = [
      'import * as ai from "./aiImport";',
      'import { recipeWithAi as read } from "./aiImport";',
      "export class Thing {",
      "  go() {",
      "    ai.recipeWithAi(1);",
      "    read(2);",
      "    read(3);",
      "  }",
      "}",
    ].join("\n");
    expect(callSites(() => src, ["src/thing.ts"])).toEqual(new Map([["src/thing.ts#Thing.go#recipeWithAi", 3]]));
  });
});
