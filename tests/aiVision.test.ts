// Pictures in an AI request (ADR 0014, route 2): the content blocks of both interfaces, the request body of aiRequest with them, and which settings
// count as an AI that takes pictures.
import { describe, expect, it } from "vitest";
import { aiRequest } from "../src/ai";
import { answerTruncated, visionSupport, visionContent } from "../src/aiVision";
import { toBase64 } from "../src/base64";
import { AI_PRESETS } from "../src/aiPresets";

const pic = { mime: "image/jpeg" as const, data: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]) };

describe("visionContent", () => {
  it("makes base64 image blocks and then the text for the Anthropic interface", () => {
    expect(visionContent("anthropic", [pic, pic], "text")).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: toBase64(pic.data) } },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: toBase64(pic.data) } },
      { type: "text", text: "text" },
    ]);
  });
  it("makes data URLs for the OpenAI compatible interface (Gemini's layer included)", () => {
    const c = visionContent("openai", [pic], "text") as { image_url?: { url: string } }[];
    expect(c[0].image_url?.url).toBe(`data:image/jpeg;base64,${toBase64(pic.data)}`);
    expect(c[1]).toEqual({ type: "text", text: "text" });
  });
  it("encodes a large strip without overflowing the call stack", () => {
    expect(atob(toBase64(new Uint8Array(3_000_000).fill(65))).length).toBe(3_000_000);
  });
});

describe("aiRequest with blocks", () => {
  const blocks = visionContent("anthropic", [pic], "t");
  it("carries the blocks as the user content on the Anthropic interface and sets no temperature", () => {
    const r = aiRequest({ provider: "anthropic", endpoint: "", model: "m" }, "k", blocks, "SYS", 4096, false);
    const body = JSON.parse(r.body) as { system: string; max_tokens: number; messages: { content: unknown }[] };
    expect([body.system, body.max_tokens, body.messages[0].content]).toEqual(["SYS", 4096, blocks]);
  });
  it("leaves temperature out on the OpenAI interface when asked, so that no second request is needed", () => {
    const r = aiRequest(
      { provider: "openai", endpoint: "https://x.example/v1", model: "m" },
      null,
      blocks,
      "SYS",
      4096,
      false,
    );
    const body = JSON.parse(r.body) as Record<string, unknown>;
    expect("temperature" in body).toBe(false);
  });
});

describe("visionSupport", () => {
  const preset = (id: string, model?: string) => {
    const p = AI_PRESETS.find((x) => x.id === id)!;
    return { aiProvider: p.provider, aiEndpoint: p.endpoint, aiPreset: id, aiModel: model ?? p.model };
  };
  it("takes Anthropic, OpenAI, Gemini, Mistral and OpenRouter as they are", () => {
    for (const id of ["anthropic", "openai", "gemini", "mistral", "openrouter"])
      expect(visionSupport(preset(id))).toBe("yes");
  });
  it("refuses Groq and Cohere models that are not vision models, and takes vision ones", () => {
    expect(visionSupport(preset("groq"))).toBe("no");
    expect(visionSupport(preset("cohere"))).toBe("no");
    expect(visionSupport(preset("groq", "meta-llama/llama-4-scout-17b"))).toBe("yes");
    expect(visionSupport(preset("cohere", "command-a-vision-07-2025"))).toBe("yes");
  });
  it("does not know about a local or own server unless the model name says vision", () => {
    expect(visionSupport(preset("ollama"))).toBe("unknown");
    expect(visionSupport(preset("ollama", "llava:13b"))).toBe("yes");
    expect(
      visionSupport({ aiProvider: "openai", aiEndpoint: "https://own.example/v1", aiPreset: "other", aiModel: "x" }),
    ).toBe("unknown");
  });
});

describe("answerTruncated", () => {
  it("sees an answer that stopped at the output limit on both interfaces", () => {
    expect(answerTruncated("anthropic", { stop_reason: "max_tokens", content: [] })).toBe(true);
    expect(answerTruncated("anthropic", { stop_reason: "end_turn" })).toBe(false);
    expect(answerTruncated("openai", { choices: [{ finish_reason: "length", message: {} }] })).toBe(true);
    expect(answerTruncated("openai", { choices: [{ finish_reason: "stop" }] })).toBe(false);
    expect(answerTruncated("openai", null)).toBe(false);
  });
});
