import { describe, expect, it } from "vitest";
import { aiRequest, type AiSettings } from "../src/ai";
import { keyOrigin, keyUse, prefixContradicts } from "../src/aiKeyBinding";
import { trySetSecret } from "../src/secretStore";

const mistral: AiSettings = { provider: "openai", endpoint: "https://api.mistral.ai/v1", model: "m" };
const openai: AiSettings = { provider: "openai", endpoint: "", model: "m" };
const groq: AiSettings = { provider: "openai", endpoint: "https://api.groq.com/openai/v1", model: "m" };

describe("the AI key belongs to its origin (#197)", () => {
  it("takes scheme, host and port of the address, the provider's default for an empty one", () => {
    expect(keyOrigin(mistral)).toBe("https://api.mistral.ai");
    expect(keyOrigin(openai)).toBe("https://api.openai.com");
    expect(keyOrigin({ provider: "anthropic", endpoint: "", model: "m" })).toBe("https://api.anthropic.com");
    expect(keyOrigin({ ...mistral, endpoint: "HTTP://Localhost:11434/v1/" })).toBe("http://localhost:11434");
    expect(keyOrigin({ ...mistral, endpoint: "nonsense" })).toBe("");
  });

  it("sends the key to the origin it was saved for", () => {
    const u = keyUse("k", "https://api.mistral.ai", mistral, "mistral");
    expect(u).toMatchObject({ key: "k", state: "ok" });
    expect(u.bindTo).toBeUndefined();
  });

  it("does not send it to another host: key for A, address B gives no Authorization header", () => {
    const u = keyUse("sk-openai", "https://api.openai.com", mistral, "mistral");
    expect(u).toEqual({ key: null, state: "foreign", host: "https://api.openai.com" });
    expect(aiRequest(mistral, u.key, "x").headers).toEqual({});
  });

  it("does not take the key from https to http, nor to another port", () => {
    const plain = { ...mistral, endpoint: "http://api.mistral.ai/v1" };
    expect(keyUse("k", "https://api.mistral.ai", plain, "x").state).toBe("foreign");
    expect(keyUse("k", "https://localhost:1", { ...plain, endpoint: "https://localhost:2" }, "x").state).toBe(
      "foreign",
    );
  });

  it("reads a bare host from the first state of the feature as an https origin", () => {
    expect(keyUse("k", "api.mistral.ai", mistral, "x")).toMatchObject({ key: "k", state: "ok" });
    expect(keyUse("k", "api.mistral.ai", { ...mistral, endpoint: "http://api.mistral.ai/v1" }, "x").state).toBe(
      "foreign",
    );
  });

  it("covers the sync case: the preset arrives from another device, the key stays where it is", () => {
    expect(keyUse("k", "https://api.openai.com", groq, "groq").key).toBeNull();
    expect(keyUse("k", "https://api.openai.com", openai, "openai").key).toBe("k");
  });

  it("has no key to send without a saved one", () => {
    expect(keyUse(null, "https://api.mistral.ai", mistral, "")).toMatchObject({ key: null, state: "none" });
  });
});

describe("a key without a remembered origin (#197)", () => {
  it("is bound silently only with no preset chosen (settings from before presets)", () => {
    expect(keyUse("sk-abc", null, mistral, "")).toMatchObject({
      key: "sk-abc",
      state: "ok",
      bindTo: "https://api.mistral.ai",
    });
    expect(keyUse("sk-abc", "", mistral, "")).toMatchObject({ state: "ok", bindTo: "https://api.mistral.ai" });
    expect(keyUse("sk-abc", undefined, mistral, "mistral")).toEqual({
      key: null,
      state: "unconfirmed",
      host: "https://api.mistral.ai",
    });
    expect(keyUse("sk-abc", null, mistral, "other").state).toBe("unconfirmed");
  });

  it("is unconfirmed when the prefix names another provider, even without a preset", () => {
    expect(keyUse("sk-ant-x", null, mistral, "").state).toBe("unconfirmed");
    expect(keyUse("gsk_x", null, mistral, "").state).toBe("unconfirmed");
    expect(keyUse("AIzaX", null, mistral, "").state).toBe("unconfirmed");
    expect(keyUse("sk-or-x", null, mistral, "").state).toBe("unconfirmed");
    expect(keyUse("sk-ant-x", null, { provider: "anthropic", endpoint: "", model: "m" }, "").state).toBe("ok");
    expect(keyUse("gsk_x", null, groq, "").state).toBe("ok");
  });

  it("is unconfirmed for an invalid address", () => {
    expect(keyUse("k", null, { ...mistral, endpoint: "nonsense" }, "").state).toBe("unconfirmed");
  });

  it("knows the prefixes and lets every other one pass", () => {
    expect(prefixContradicts("sk-ant-1", "https://api.anthropic.com")).toBe(false);
    expect(prefixContradicts("AIza1", "https://generativelanguage.googleapis.com")).toBe(false);
    expect(prefixContradicts("sk-or-1", "https://openrouter.ai")).toBe(false);
    expect(prefixContradicts("sk-or-1", "https://evil-openrouter.ai")).toBe(true);
    expect(prefixContradicts("sk-proj-1", "https://api.mistral.ai")).toBe(false);
    expect(prefixContradicts("plain", "http://localhost:1234")).toBe(false);
  });
});

describe("saving a secret", () => {
  it("runs what follows only after the write worked", () => {
    const calls: string[] = [];
    expect(trySetSecret({ setSecret: () => calls.push("set") }, "id", "v", () => calls.push("after"))).toBe(true);
    expect(calls).toEqual(["set", "after"]);
  });

  it("leaves everything else untouched if the secret storage throws (a removal as well)", () => {
    const calls: string[] = [];
    const broken = {
      setSecret: () => {
        throw new Error("no keychain");
      },
    };
    expect(trySetSecret(broken, "id", "v", () => calls.push("after"))).toBe(false);
    expect(trySetSecret(broken, "id", "", () => calls.push("after"))).toBe(false);
    expect(calls).toEqual([]);
  });
});
