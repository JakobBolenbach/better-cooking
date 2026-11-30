import { beforeEach, describe, expect, it } from "vitest";
import { testOutcome, testPrecheck, testRequest, testUnreachable, type TestKind } from "../src/aiTest";
import type { AiProvider, AiSettings } from "../src/ai";
import type { KeyUse } from "../src/aiKeyBinding";
import { setLanguage } from "../src/i18n";

beforeEach(() => setLanguage("en"));

// Answers as the providers' OpenAI-compatible (or Anthropic) interfaces shape them, written by hand for this test.
const chat = (content: string | null) => ({ choices: [{ index: 0, message: { role: "assistant", content } }] });
const claude = (text: string) => ({ type: "message", content: [{ type: "text", text }] });
const error = (message: string) => ({ error: { message } });

interface Case {
  name: string;
  provider: AiProvider;
  status: number;
  json: unknown;
  kind: TestKind;
}

const cases: Case[] = [
  { name: "OpenAI works", provider: "openai", status: 200, json: chat('{"ok": true}'), kind: "ok" },
  { name: "Anthropic works", provider: "anthropic", status: 200, json: claude('{"ok": true}'), kind: "ok" },
  {
    name: "Gemini works, JSON in a code fence",
    provider: "openai",
    status: 200,
    json: chat('```json\n{"ok": true}\n```'),
    kind: "ok",
  },
  { name: "Mistral works", provider: "openai", status: 200, json: chat(' {"ok":true} '), kind: "ok" },
  { name: "Ollama works", provider: "openai", status: 200, json: chat('{"ok": true}'), kind: "ok" },
  {
    name: "small local model chats instead of JSON",
    provider: "openai",
    status: 200,
    json: chat("Sure, the connection works!"),
    kind: "noJson",
  },
  { name: "empty answer", provider: "openai", status: 200, json: chat(null), kind: "empty" },
  {
    name: "OpenAI wrong key",
    provider: "openai",
    status: 401,
    json: error("Incorrect API key provided: sk-…"),
    kind: "key",
  },
  {
    name: "Anthropic wrong key",
    provider: "anthropic",
    status: 401,
    json: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } },
    kind: "key",
  },
  { name: "Groq wrong key", provider: "openai", status: 401, json: error("Invalid API Key"), kind: "key" },
  {
    name: "Gemini wrong key (400)",
    provider: "openai",
    status: 400,
    json: [{ error: { code: 400, message: "API key not valid. Please pass a valid API key." } }],
    kind: "key",
  },
  { name: "Mistral forbidden", provider: "openai", status: 403, json: { message: "Forbidden" }, kind: "key" },
  {
    name: "OpenAI unknown model",
    provider: "openai",
    status: 404,
    json: error("The model `gpt-9` does not exist or you do not have access to it."),
    kind: "model",
  },
  {
    name: "Anthropic unknown model",
    provider: "anthropic",
    status: 404,
    json: { type: "error", error: { type: "not_found_error", message: "model: claude-9" } },
    kind: "model",
  },
  {
    name: "Gemini unknown model",
    provider: "openai",
    status: 404,
    json: [
      {
        error: {
          code: 404,
          message: "models/gemini-9 is not found for API version v1beta, or is not supported for generateContent.",
        },
      },
    ],
    kind: "model",
  },
  {
    name: "Ollama model not pulled",
    provider: "openai",
    status: 404,
    json: error('model "llama9" not found, try pulling it first'),
    kind: "model",
  },
  {
    name: "Mistral invalid model",
    provider: "openai",
    status: 400,
    json: { message: "Invalid model: mistral-9", type: "invalid_model" },
    kind: "model",
  },
  {
    name: "OpenRouter invalid model",
    provider: "openai",
    status: 400,
    json: error("x/y is not a valid model ID"),
    kind: "model",
  },
  {
    name: "wrong path (404 without model)",
    provider: "openai",
    status: 404,
    json: { detail: "Not Found" },
    kind: "address",
  },
  { name: "web page instead of an API (404, no JSON)", provider: "openai", status: 404, json: null, kind: "address" },
  { name: "web page answers 200", provider: "openai", status: 200, json: null, kind: "address" },
  {
    name: "OpenAI no quota",
    provider: "openai",
    status: 429,
    json: error("You exceeded your current quota"),
    kind: "limit",
  },
  {
    name: "Anthropic no credit",
    provider: "anthropic",
    status: 400,
    json: error("Your credit balance is too low to access the Anthropic API."),
    kind: "limit",
  },
  {
    name: "Gemini 403 for the region",
    provider: "openai",
    status: 403,
    json: [{ error: { code: 403, message: "User location is not supported for the API use." } }],
    kind: "http",
  },
  {
    name: "403 API switched off",
    provider: "openai",
    status: 403,
    json: error("Generative Language API has not been used in project 1 before or it is disabled."),
    kind: "http",
  },
  {
    name: "403 with a clear key reference",
    provider: "openai",
    status: 403,
    json: error("The API key lacks permission"),
    kind: "key",
  },
  {
    name: "model words win over key words",
    provider: "openai",
    status: 400,
    json: error("The model `x` does not exist or your API key has no access to it."),
    kind: "model",
  },
  {
    name: "structured 404 without a model",
    provider: "openai",
    status: 404,
    json: error("Resource not found: /v1/chat"),
    kind: "http",
  },
  {
    name: "200 JSON of another service",
    provider: "openai",
    status: 200,
    json: { status: "ok", version: "1" },
    kind: "address",
  },
  {
    name: "200 JSON of another service (Anthropic)",
    provider: "anthropic",
    status: 200,
    json: { choices: [] },
    kind: "address",
  },
  {
    name: "insufficient permissions are no quota",
    provider: "openai",
    status: 400,
    json: error("Insufficient permissions for this operation"),
    kind: "http",
  },
  {
    name: "invalid max_tokens is no key problem",
    provider: "openai",
    status: 400,
    json: error("Invalid 'max_tokens': integer above maximum value."),
    kind: "http",
  },
  {
    name: "context length is no key or model problem",
    provider: "openai",
    status: 400,
    json: error("This model's maximum context length is 8192 tokens. However, your messages resulted in 9000 tokens."),
    kind: "http",
  },
  {
    name: "invalid schema for key is no key problem",
    provider: "openai",
    status: 400,
    json: error("Invalid schema for key 'x'."),
    kind: "http",
  },
  {
    name: "bearer token rejected (400)",
    provider: "openai",
    status: 400,
    json: error("Bearer token is malformed"),
    kind: "key",
  },
  { name: "403 Unauthorized", provider: "openai", status: 403, json: { message: "Unauthorized" }, kind: "key" },
  { name: "overloaded", provider: "openai", status: 503, json: error("overloaded"), kind: "server" },
  {
    name: "temperature refused",
    provider: "openai",
    status: 400,
    json: error("Unsupported value: 'temperature' does not support 0 with this model."),
    kind: "http",
  },
];

describe("reading the answer of the connection test (#197)", () => {
  it.each(cases)("$name", ({ provider, status, json, kind }) => {
    const r = testOutcome(provider, status, json);
    expect(r.kind).toBe(kind);
    expect(r.ok).toBe(kind === "ok");
    expect(r.message).not.toBe("");
  });

  it("names the provider's own words for a model that is unknown", () => {
    expect(testOutcome("openai", 404, error("The model `gpt-9` does not exist")).message).toContain("`gpt-9`");
  });

  it("never shows a long error text in full", () => {
    expect(testOutcome("openai", 400, error("x ".repeat(500))).message.length).toBeLessThan(260);
  });

  it("says when the address cannot be reached", () => {
    const r = testUnreachable("net::ERR_CONNECTION_REFUSED");
    expect(r).toMatchObject({ ok: false, kind: "unreachable" });
    expect(r.message).toContain("ERR_CONNECTION_REFUSED");
  });
});

describe("before any request", () => {
  const s: AiSettings = { provider: "openai", endpoint: "https://api.mistral.ai/v1", model: "mistral-small-latest" };

  const use = (state: "none" | "ok" | "foreign" | "unconfirmed"): KeyUse => ({
    key: state === "ok" ? "k" : null,
    state,
    host: state === "foreign" ? "api.openai.com" : "",
  });

  it("asks for a model and for a key without touching the network", () => {
    expect(testPrecheck({ ...s, model: " " }, use("ok"), true, "Mistral")?.kind).toBe("needModel");
    expect(testPrecheck(s, use("none"), true, "Mistral")?.kind).toBe("needKey");
    expect(testPrecheck(s, use("none"), false, "Ollama")).toBeNull();
    expect(testPrecheck(s, use("ok"), true, "Mistral")).toBeNull();
  });

  it("says that a saved key belongs to another provider, and does not mind for a server without a key", () => {
    const r = testPrecheck(s, use("foreign"), true, "Mistral");
    expect(r?.kind).toBe("foreignKey");
    expect(r?.message).toContain("api.openai.com");
    expect(r?.message).toContain("Mistral");
    expect(testPrecheck(s, use("foreign"), false, "Ollama")).toBeNull();
  });

  it("says when a saved key is not confirmed for this address", () => {
    const r = testPrecheck(s, { ...use("unconfirmed"), host: "https://api.mistral.ai" }, true, "Mistral");
    expect(r?.kind).toBe("unconfirmedKey");
    expect(r?.message).toContain("https://api.mistral.ai");
    expect(testPrecheck(s, use("unconfirmed"), false, "Ollama")).toBeNull();
  });

  it("builds the small request with the import's request code", () => {
    const r = testRequest(s, " k ");
    expect(r.url).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(r.headers).toMatchObject({ Authorization: "Bearer k" });
    const body = JSON.parse(r.body) as { messages: { content: string }[] };
    expect(body.messages.at(-1)?.content).not.toMatch(/recipe/i);
    expect(body).not.toHaveProperty("response_format");
    const a = testRequest({ provider: "anthropic", endpoint: "", model: "m" }, "k");
    expect(a.url).toBe("https://api.anthropic.com/v1/messages");
    expect((JSON.parse(a.body) as { max_tokens: number }).max_tokens).toBe(64);
  });
});
