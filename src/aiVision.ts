// Pictures in a request to the user's own AI (ADR 0014, route 2): the image content blocks of the Anthropic interface and of the OpenAI-compatible one
// (Gemini's OpenAI layer included), base64 of the bytes, and whether the configured model can take pictures at all. The request itself is built by
// aiRequest in src/ai.ts, which takes the blocks as its content. Pure, tested in tests/aiVision.test.ts.
import type { AiProvider } from "./ai";
import { currentPreset } from "./aiPresets";
import { toBase64 } from "./base64";

/** One picture to send: the bytes of a JPEG (the strips are always JPEG, src/receiptStrips.ts). */
export interface AiPicture {
  mime: "image/jpeg" | "image/png" | "image/webp";
  data: Uint8Array;
}

/** The content of a user message: the pictures in order, then the text. */
export function visionContent(provider: AiProvider, pictures: AiPicture[], text: string): unknown[] {
  const blocks = pictures.map((p) =>
    provider === "anthropic"
      ? { type: "image", source: { type: "base64", media_type: p.mime, data: toBase64(p.data) } }
      : { type: "image_url", image_url: { url: `data:${p.mime};base64,${toBase64(p.data)}` } },
  );
  return [...blocks, { type: "text", text }];
}

export type VisionSupport = "yes" | "no" | "unknown";

const VISION_MODEL =
  /vision|llava|\bvl\b|-vl|vl-|pixtral|moondream|minicpm-v|bakllava|gemma-?3|gemma-?4|llama-?4|scout|maverick/i;

/**
 * Whether the configured model takes pictures, from what the settings know (the provider interface, the recognised preset, the model name):
 * Anthropic, OpenAI, Gemini, Mistral and OpenRouter models do; Groq and Cohere only with a vision model; a local or own server is `unknown`
 * unless the model name says vision. "no" means no request is made; "unknown" lets the request go and the provider's own answer says if it failed.
 */
export function visionSupport(s: {
  aiProvider: AiProvider;
  aiEndpoint: string;
  aiPreset?: string;
  aiModel: string;
}): VisionSupport {
  if (s.aiProvider === "anthropic") return "yes";
  const vision = VISION_MODEL.test(s.aiModel);
  switch (currentPreset(s).id) {
    case "openai":
    case "gemini":
    case "mistral":
    case "openrouter":
      return "yes";
    case "groq":
    case "cohere":
      return vision ? "yes" : "no";
    default:
      return vision ? "yes" : "unknown";
  }
}

/** The answer stopped because the output limit was reached (Anthropic `stop_reason` "max_tokens", OpenAI interface `finish_reason` "length"): its JSON is cut off. */
export function answerTruncated(provider: AiProvider, json: unknown): boolean {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  if (provider === "anthropic") return o.stop_reason === "max_tokens";
  const first = Array.isArray(o.choices) ? (o.choices[0] as Record<string, unknown> | undefined) : undefined;
  return first?.finish_reason === "length";
}
