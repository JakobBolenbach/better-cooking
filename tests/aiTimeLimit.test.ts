// @vitest-environment jsdom
// A request to the AI that never answers counts as failed after the time limit (#589); the late answer is ignored.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let answer: Promise<{ status: number; json: unknown }> = new Promise(() => undefined);
vi.mock("obsidian", () => ({ requestUrl: () => answer }));

import { AI_TIME_LIMIT_MS, sendOnce } from "../src/aiImport";
import { aiRequest } from "../src/ai";
import { setLanguage } from "../src/i18n";

const ai = { provider: "openai" as const, endpoint: "https://api.example.org/v1", model: "slow" };
const request = () => aiRequest(ai, "test-key", "text", "system", undefined, true);

beforeEach(() => {
  setLanguage("en");
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("sendOnce time limit", () => {
  it("fails with the time-limit message when the AI never answers", async () => {
    answer = new Promise(() => undefined);
    const sent = sendOnce(request());
    await vi.advanceTimersByTimeAsync(AI_TIME_LIMIT_MS);
    expect(await sent).toEqual({ failed: "the AI did not answer within 3 minutes" });
  });

  it("keeps an answer that comes before the limit, and leaves no timer behind", async () => {
    answer = Promise.resolve({ status: 200, json: { ok: true } });
    expect(await sendOnce(request())).toEqual({ status: 200, json: { ok: true } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is long enough for a slow model reading pictures", () => {
    expect(AI_TIME_LIMIT_MS).toBeGreaterThanOrEqual(120_000);
  });
});
