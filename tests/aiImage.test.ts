// A picture from the own AI (ADR 0013, #267): which providers can, the request, the prompt and the answer.
import { beforeEach, describe, expect, it } from "vitest";
import {
  imageFromAnswer,
  imageModel,
  imagePrompt,
  imageRequest,
  imageSupport,
  pictureQuestion,
  pictureSettings,
} from "../src/aiImage";
import { AI_PRESETS } from "../src/aiPresets";
import { setLanguage } from "../src/i18n";

const openai = { provider: "openai" as const, endpoint: "https://api.openai.com/v1", model: "x" };
const gemini = {
  provider: "openai" as const,
  endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
  model: "x",
};
const jpegB64 = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(200).fill(7)));
const answer = (b64: string) => ({ data: [{ b64_json: b64 }] });

beforeEach(() => setLanguage("en"));

describe("which providers can make pictures", () => {
  it("OpenAI and Gemini can; Anthropic, Groq, Mistral, Cohere, OpenRouter, local servers and unknown addresses cannot", () => {
    expect(imageSupport(openai)?.model).toBe("gpt-image-2");
    expect(imageSupport(gemini)?.model).toBe("gemini-2.5-flash-image");
    expect(imageSupport({ provider: "anthropic", endpoint: "", model: "x" })).toBeUndefined();
    for (const id of ["mistral", "openrouter", "groq", "cohere", "ollama", "lmstudio", "other"])
      expect(AI_PRESETS.find((p) => p.id === id)?.image, id).toBeUndefined();
    expect(imageSupport({ provider: "openai", endpoint: "http://localhost:11434/v1", model: "x" })).toBeUndefined();
    expect(imageSupport({ provider: "openai", endpoint: "https://my.example/v1", model: "x" })).toBeUndefined();
  });
  it("the setting 'Image model' replaces the preset's suggestion", () => {
    expect(imageModel(openai, "")).toBe("gpt-image-2");
    expect(imageModel(openai, " my-image ")).toBe("my-image");
  });
});

describe("imageRequest", () => {
  it("goes to the images endpoint of the same address, with the same key, for OpenAI with size, quality and format", () => {
    const r = imageRequest(openai, " sk-1 ", "gpt-image-2", "a dish");
    expect(r.url).toBe("https://api.openai.com/v1/images/generations");
    expect(r.method).toBe("POST");
    expect(r.headers).toEqual({ Authorization: "Bearer sk-1" });
    expect(JSON.parse(r.body)).toEqual({
      model: "gpt-image-2",
      prompt: "a dish",
      n: 1,
      size: "1536x1024",
      quality: "low",
      output_format: "jpeg",
    });
  });
  it("sends Gemini only model, prompt and the answer format", () => {
    const r = imageRequest(gemini, "AIza", "gemini-2.5-flash-image", "p");
    expect(r.url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/images/generations");
    expect(JSON.parse(r.body)).toEqual({
      model: "gemini-2.5-flash-image",
      prompt: "p",
      n: 1,
      response_format: "b64_json",
    });
  });
});

describe("imagePrompt", () => {
  it("describes the finished, served dish in natural light, without text or people", () => {
    const p = imagePrompt({ title: "Tomato soup", description: "Creamy and quick." });
    expect(p).toContain('"Tomato soup": Creamy and quick.');
    expect(p).toMatch(/served/);
    expect(p).toMatch(/natural daylight/);
    expect(p).toMatch(/No text.*no people/);
    expect(p).toMatch(/landscape/);
  });
  it("cuts the title down to plain text", () => {
    expect(imagePrompt({ title: "A <b>[x]</b> `y`" })).not.toMatch(/[<>[\]`]/);
  });
});

describe("imageFromAnswer", () => {
  it("returns the picture of a base64 answer when the bytes really are an image", () => {
    const r = imageFromAnswer(openai, 200, answer(jpegB64));
    expect("file" in r && r.file.extension).toBe("jpg");
  });
  it("refuses an answer whose bytes are no known image, whatever the field says", () => {
    const svg = btoa("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>".padEnd(300, " "));
    expect(imageFromAnswer(openai, 200, answer(svg))).toEqual({
      error: "The picture request returned no usable image.",
    });
  });
  it("refuses a missing or wrong field, and an address that sends text instead of JSON", () => {
    for (const json of [
      null,
      {},
      { data: [] },
      { data: [{ url: "https://x.example/a.png" }] },
      { data: [{ b64_json: 5 }] },
    ])
      expect("error" in imageFromAnswer(openai, 200, json)).toBe(true);
  });
  it("explains a rejected key, a missing model and, for Google, that a paid key is needed", () => {
    expect(imageFromAnswer(openai, 401, {})).toEqual({ error: "The AI key is rejected for pictures." });
    expect(imageFromAnswer(openai, 404, { error: { message: "The model `x` does not exist" } })).toEqual({
      error: expect.stringContaining("image model") as string,
    });
    expect(imageFromAnswer(gemini, 429, { error: { message: "Quota exceeded" } })).toEqual({
      error: expect.stringContaining("paid key") as string,
    });
    expect(imageFromAnswer(openai, 429, { error: { message: "Quota exceeded" } })).toEqual({
      error: expect.stringContaining("no credit") as string,
    });
    expect(imageFromAnswer(openai, 400, { error: { message: "bad size" } })).toEqual({
      error: "Your provider refused the picture (bad size).",
    });
  });
});

describe("the settings", () => {
  it("uses the AI only after a yes and only where the provider can", () => {
    const s = { aiImageModel: "m", findPhotos: true };
    expect(pictureSettings(openai, { ...s, aiPictures: "on" })).toEqual({ useAi: true, model: "m", photos: true });
    expect(pictureSettings(openai, { ...s, aiPictures: "ask" }).useAi).toBe(false);
    expect(pictureSettings(openai, { ...s, aiPictures: "off" }).useAi).toBe(false);
    expect(
      pictureSettings({ ...openai, endpoint: "http://localhost:11434/v1" }, { ...s, aiPictures: "on" }).useAi,
    ).toBe(false);
  });
  it("asks the cost question only while the mode is 'ask' and the provider can", () => {
    expect(pictureQuestion(openai, "ask")).toEqual({ min: 1, max: 4 });
    expect(pictureQuestion(gemini, "ask")).toEqual({ min: 4, max: 4 });
    expect(pictureQuestion(openai, "on")).toBeUndefined();
    expect(pictureQuestion(openai, "off")).toBeUndefined();
    expect(pictureQuestion({ provider: "anthropic", endpoint: "", model: "m" }, "ask")).toBeUndefined();
  });
});
