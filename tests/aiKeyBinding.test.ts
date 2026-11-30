import { describe, expect, it } from "vitest";
import { aiRequest, type AiSettings } from "../src/ai";
import { keyHost, keyUse } from "../src/aiKeyBinding";

const mistral: AiSettings = { provider: "openai", endpoint: "https://api.mistral.ai/v1", model: "m" };
const openai: AiSettings = { provider: "openai", endpoint: "", model: "m" };

describe("the AI key belongs to its host (#197)", () => {
  it("takes the host of the address, the provider's default for an empty one", () => {
    expect(keyHost(mistral)).toBe("api.mistral.ai");
    expect(keyHost(openai)).toBe("api.openai.com");
    expect(keyHost({ provider: "anthropic", endpoint: "", model: "m" })).toBe("api.anthropic.com");
    expect(keyHost({ ...mistral, endpoint: "HTTP://Localhost:11434/v1/" })).toBe("localhost:11434");
    expect(keyHost({ ...mistral, endpoint: "nonsense" })).toBe("");
  });

  it("sends the key to the host it was saved for", () => {
    const u = keyUse("k", "api.mistral.ai", mistral);
    expect(u).toMatchObject({ key: "k", state: "ok" });
    expect(u.bindTo).toBeUndefined();
  });

  it("does not send it to another host: key for A, address B gives no Authorization header", () => {
    const u = keyUse("sk-openai", "api.openai.com", mistral);
    expect(u).toEqual({ key: null, state: "foreign", host: "api.openai.com" });
    expect(aiRequest(mistral, u.key, "x").headers).toEqual({});
  });

  it("covers the sync case: the preset arrives from another device, the key stays where it is", () => {
    // This device saved its key for OpenAI; data.json now says Groq.
    const groq: AiSettings = { provider: "openai", endpoint: "https://api.groq.com/openai/v1", model: "m" };
    expect(keyUse("k", "api.openai.com", groq).key).toBeNull();
    expect(keyUse("k", "api.openai.com", openai).key).toBe("k");
  });

  it("binds a key without a host (saved before this rule) to the address it is used with", () => {
    expect(keyUse("k", null, mistral)).toMatchObject({ key: "k", state: "ok", bindTo: "api.mistral.ai" });
    expect(keyUse("k", "", mistral).bindTo).toBe("api.mistral.ai");
    expect(keyUse("k", undefined, { ...mistral, endpoint: "nonsense" }).bindTo).toBeUndefined();
  });

  it("has no key to send without a saved one", () => {
    expect(keyUse(null, "api.mistral.ai", mistral)).toMatchObject({ key: null, state: "none" });
  });
});
