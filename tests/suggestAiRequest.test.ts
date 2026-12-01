// Ideas and "Save as recipe" (#249, part 2) through the request path: the ingredients and the titles given go in the
// user message only, as material; saving makes a second request and writes a note marked as made by the own AI,
// without a source address; errors read like those of the other AI features.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { url: string; body: string }[] = [];
let answers: { status: number; json: unknown }[] = [];
vi.mock("obsidian", () => ({
  requestUrl: async (r: { url: string; body: string }) => {
    sent.push(r);
    return answers.shift() ?? { status: 500, json: null };
  },
}));
const saved: { note: string }[] = [];
vi.mock("../src/localImport", () => ({
  loadPage: async () => ({ error: "no" }),
  saveRecipe: async (_a: unknown, _f: string, r: { title: string }, o: Record<string, unknown>) => {
    saved.push({ note: JSON.stringify({ ...r, ...o, format: undefined }) });
    return { status: "gespeichert", path: `Recipes/${r.title}.md`, title: r.title, state: "ok" };
  },
}));

import { saveIdeaWithAi, suggestWithAi } from "../src/aiImport";
import { setLanguage } from "../src/i18n";
import { SAVE_INSTRUCTIONS, SUGGEST_INSTRUCTIONS } from "../src/suggestAi";
import { DEFAULT_FORMAT } from "../src/noteFormat";

const ai = { provider: "openai" as const, endpoint: "https://api.example.org/v1", model: "m" };
const chat = (content: string) => ({ status: 200, json: { choices: [{ message: { role: "assistant", content } }] } });
const body = (n: number) => JSON.parse(sent[n].body) as { messages: { role: string; content: string }[] };

beforeEach(() => {
  setLanguage("en");
  sent.length = 0;
  saved.length = 0;
  answers = [];
});

describe("suggestWithAi", () => {
  it("sends the chips, the language and the titles given, and returns the ideas", async () => {
    answers = [
      chat('{"ideas": [{"title": "Cream pasta", "description": "Quick.", "uses": ["cream"], "missing": []}]}'),
    ];
    const r = await suggestWithAi(ai, "k", ["cream", "spaghetti"], "en", ["Tomato soup"]);
    expect(r).toEqual({
      ok: true,
      ideas: [{ title: "Cream pasta", description: "Quick.", uses: ["cream"], missing: [] }],
    });
    expect(sent).toHaveLength(1);
    expect(body(0).messages[0]).toEqual({ role: "system", content: SUGGEST_INSTRUCTIONS });
    expect(body(0).messages[1].content).toContain("- cream\n- spaghetti");
    expect(body(0).messages[1].content).toContain("Ideas already given:\n- Tomato soup");
  });
  it("is a message for prose and for an HTTP error", async () => {
    answers = [chat("How about pasta?")];
    expect(await suggestWithAi(ai, "k", ["a"], "en", [])).toEqual({
      ok: false,
      message: "The AI's answer held no recipe ideas. Try again.",
    });
    answers = [{ status: 429, json: { error: { message: "slow down" } } }];
    expect((await suggestWithAi(ai, "k", ["a"], "en", [])).ok).toBe(false);
  });
});

describe("saveIdeaWithAi", () => {
  const idea = { title: "Cream pasta", description: "Quick.", uses: ["cream"], missing: ["salt"] };
  it("asks for the full recipe and saves it as made by the own AI, without a source", async () => {
    answers = [
      chat(
        JSON.stringify({
          name: "Cream pasta",
          recipeIngredient: ["200 ml cream", "400 g spaghetti"],
          recipeInstructions: [{ "@type": "HowToStep", text: "Cook it." }],
          image: "http://evil.example/x.png",
          author: "A famous chef",
          url: "http://evil.example/r",
        }),
      ),
    ];
    const r = await saveIdeaWithAi({} as never, "Recipes", ai, "k", idea, [], DEFAULT_FORMAT);
    expect(r).toMatchObject({ status: "gespeichert", path: "Recipes/Cream pasta.md" });
    expect(sent).toHaveLength(1);
    expect(body(0).messages[0]).toEqual({ role: "system", content: SAVE_INSTRUCTIONS });
    expect(body(0).messages[1].content).toContain("Title: Cream pasta");
    const o = JSON.parse(saved[0].note) as Record<string, unknown>;
    expect(o.via).toBe("suggested");
    expect(o.source).toBeUndefined();
    expect(o.coverUrl).toBeUndefined();
    expect(o.via).toBe("suggested");
    expect(JSON.parse(saved[0].note)).not.toHaveProperty("author", "A famous chef");
    expect(saved[0].note).not.toContain("evil.example");
    expect(saved[0].note).not.toContain("famous chef");
  });
  it("is a message, and writes nothing, for an answer without steps or without ingredients", async () => {
    answers = [chat(JSON.stringify({ name: "Cream pasta", recipeIngredient: ["200 ml cream"] }))];
    expect((await saveIdeaWithAi({} as never, "R", ai, "k", idea, [], DEFAULT_FORMAT)).status).toBe("fehler");
    answers = [
      chat(JSON.stringify({ name: "Cream pasta", recipeInstructions: [{ "@type": "HowToStep", text: "Cook." }] })),
    ];
    expect((await saveIdeaWithAi({} as never, "R", ai, "k", idea, [], DEFAULT_FORMAT)).status).toBe("fehler");
    expect(saved).toHaveLength(0);
  });
  it("is a message, and writes nothing, when the answer is no recipe or the AI fails", async () => {
    answers = [chat("Here is a nice recipe: mix everything.")];
    expect((await saveIdeaWithAi({} as never, "R", ai, "k", idea, [], DEFAULT_FORMAT)).status).toBe("fehler");
    answers = [{ status: 500, json: null }];
    expect((await saveIdeaWithAi({} as never, "R", ai, "k", idea, [], DEFAULT_FORMAT)).status).toBe("fehler");
    expect(saved).toHaveLength(0);
  });
});
