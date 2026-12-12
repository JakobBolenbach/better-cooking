// @vitest-environment jsdom
// A request to the AI that never answers counts as failed after its time limit (#589); the late answer is ignored. A model
// on the user's own computer or network gets more time, the connection test less.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let answer: () => Promise<{ status: number; json: unknown }> = () => new Promise(() => undefined);
const asked: string[] = [];
vi.mock("obsidian", () => ({
  requestUrl: (r: { url: string }) => {
    asked.push(r.url);
    return answer();
  },
}));

import {
  AI_LOCAL_TIME_LIMIT_MS,
  AI_TEST_TIME_LIMIT_MS,
  AI_TIME_LIMIT_MS,
  aiTimeLimit,
  sendAi,
  sendOnce,
  testConnection,
} from "../src/aiImport";
import { aiRequest } from "../src/ai";
import { setLanguage } from "../src/i18n";

const ai = { provider: "openai" as const, endpoint: "https://api.example.org/v1", model: "slow" };
const build = (t: boolean) => aiRequest(ai, "test-key", "text", "system", undefined, t);
const never = () => new Promise<never>(() => undefined);

beforeEach(() => {
  setLanguage("en");
  asked.length = 0;
  answer = never;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("sendOnce time limit", () => {
  it("fails as late with its own message when the AI never answers", async () => {
    const sent = sendOnce(build(true), AI_TIME_LIMIT_MS);
    await vi.advanceTimersByTimeAsync(AI_TIME_LIMIT_MS);
    expect(await sent).toEqual({
      failed: "The AI did not answer within 3 minutes. The request may still run at the provider and use up quota.",
      late: true,
    });
  });

  it("keeps an answer that comes before the limit, and leaves no timer behind", async () => {
    answer = () => Promise.resolve({ status: 200, json: { ok: true } });
    expect(await sendOnce(build(true), AI_TIME_LIMIT_MS)).toEqual({ status: 200, json: { ok: true } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("sends no second request after the limit (no retry without temperature)", async () => {
    const sent = sendAi(ai, build);
    await vi.advanceTimersByTimeAsync(AI_TIME_LIMIT_MS);
    expect(await sent).toMatchObject({ late: true });
    expect(asked).toHaveLength(1);
  });
});

describe("aiTimeLimit", () => {
  it("gives a provider on the internet the normal limit, also with the provider's own address", () => {
    expect(aiTimeLimit(ai)).toBe(AI_TIME_LIMIT_MS);
    expect(aiTimeLimit({ endpoint: "" })).toBe(AI_TIME_LIMIT_MS);
  });

  it("gives a model on this computer or the home network more time", () => {
    expect(aiTimeLimit({ endpoint: "http://localhost:11434/v1" })).toBe(AI_LOCAL_TIME_LIMIT_MS);
    expect(aiTimeLimit({ endpoint: "http://192.168.1.20:1234/v1" })).toBe(AI_LOCAL_TIME_LIMIT_MS);
    expect(AI_LOCAL_TIME_LIMIT_MS).toBeGreaterThan(AI_TIME_LIMIT_MS);
  });
});

describe("the connection test", () => {
  it("gives up after its short limit with a message about the model, not the address", async () => {
    const use = { key: "test-key", state: "ok" as const, host: "api.example.org" };
    const r = testConnection(ai, use, true, "Example");
    await vi.advanceTimersByTimeAsync(AI_TEST_TIME_LIMIT_MS);
    expect(await r).toMatchObject({
      ok: false,
      message: "The AI did not answer within 30 seconds. Check the model and the provider.",
    });
  });
});
