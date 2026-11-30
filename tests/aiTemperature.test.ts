// Reasoning models reject `temperature: 0` (#211): the request is sent once more without it, for an import and for
// the connection test; any other error is not retried. Answers written by hand in the providers' shape.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { url: string; body: string }[] = [];
let answers: { status: number; json: unknown }[] = [];
vi.mock("obsidian", () => ({
  requestUrl: async (r: { url: string; body: string }) => {
    sent.push(r);
    return answers.shift() ?? { status: 500, json: null };
  },
}));

import { recipeWithAi, testConnection } from "../src/aiImport";
import { aiRequest, rejectsTemperature } from "../src/ai";
import { DEFAULT_FORMAT } from "../src/noteFormat";
import { setLanguage } from "../src/i18n";

const ai = { provider: "openai" as const, endpoint: "https://api.example.org/v1", model: "reasoner" };
const chat = (content: string) => ({ choices: [{ index: 0, message: { role: "assistant", content } }] });
const refused = (message: string) => ({ status: 400, json: { error: { message, param: "temperature" } } });
const RECIPE = JSON.stringify({
  name: "Tomato soup",
  recipeYield: "2",
  recipeIngredient: ["4 tomatoes", "1 onion"],
  recipeInstructions: ["Cook the tomatoes with the onion for 20 minutes."],
});
const bodies = () => sent.map((r) => JSON.parse(r.body) as Record<string, unknown>);

beforeEach(() => {
  setLanguage("en");
  sent.length = 0;
  answers = [];
});

describe("rejectsTemperature", () => {
  it("is a 400 whose message names temperature", () => {
    const openai =
      "Unsupported value: 'temperature' does not support 0 with this model. Only the default (1) value is supported.";
    expect(rejectsTemperature(400, { error: { message: openai } })).toBe(true);
    expect(rejectsTemperature(400, [{ error: { message: "temperature must be 1 for this model" } }])).toBe(true);
    expect(rejectsTemperature(400, { error: { message: "Invalid model" } })).toBe(false);
    expect(rejectsTemperature(401, { error: { message: "temperature" } })).toBe(false);
  });
});

describe("aiRequest", () => {
  it("leaves temperature out when asked", () => {
    expect(JSON.parse(aiRequest(ai, "k", "c").body)).toHaveProperty("temperature", 0);
    expect(JSON.parse(aiRequest(ai, "k", "c", undefined, undefined, false).body)).not.toHaveProperty("temperature");
  });
});

describe("one retry without temperature", () => {
  it("imports with a model that rejects temperature 0", async () => {
    answers = [
      refused("Unsupported value: 'temperature' does not support 0 with this model."),
      { status: 200, json: chat(RECIPE) },
    ];
    const r = await recipeWithAi(ai, "k", { text: "Tomato soup: tomatoes, onion, cook." }, DEFAULT_FORMAT);
    expect(r).toHaveProperty("recipe.title", "Tomato soup");
    expect(bodies().map((b) => "temperature" in b)).toEqual([true, false]);
  });

  it("tests the connection with such a model", async () => {
    answers = [refused("temperature: only 1 is allowed"), { status: 200, json: chat('{"ok": true}') }];
    const use = { key: "k", state: "ok" as const, host: "https://api.example.org" };
    const r = await testConnection(ai, use, true, "Example");
    expect(r.kind).toBe("ok");
    expect(sent).toHaveLength(2);
  });

  it("does not retry other errors", async () => {
    answers = [refused("Invalid model reasoner"), { status: 200, json: chat(RECIPE) }];
    const r = await recipeWithAi(ai, "k", { text: "Tomato soup" }, DEFAULT_FORMAT);
    expect(r).toHaveProperty("error");
    expect(sent).toHaveLength(1);
  });
});
