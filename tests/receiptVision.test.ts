// The request of the AI route (ADR 0014, route 2) through Obsidian's requestUrl, faked: the strips go as image blocks, the system text is the fixed one, the key
// goes only in the header, there is exactly one request even when the provider refuses, and the settings decide whether the click can do anything.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { url: string; body: string; headers: Record<string, string> }[] = [];
let answers: { status: number; json: unknown }[] = [];
vi.mock("obsidian", () => ({
  requestUrl: async (r: { url: string; body: string; headers: Record<string, string> }) => {
    sent.push(r);
    return answers.shift() ?? { status: 500, json: null };
  },
  Platform: { isMobile: false },
  loadPdfJs: async () => {
    throw new Error("no pdf.js in a unit test");
  },
}));

import { setLanguage } from "../src/i18n";
import { RECEIPT_INSTRUCTIONS } from "../src/receipts/aiPrompt";
import { askWithStrips, receiptVision, visionInfo, type VisionHost } from "../src/receiptVision";

const strips = [1, 2].map((n) => ({ mime: "image/jpeg" as const, data: new Uint8Array([0xff, 0xd8, 0xff, n]) }));
const host = (over: Partial<VisionHost & { s: Record<string, string> }> = {}): VisionHost => {
  const s = {
    aiProvider: "openai" as const,
    aiEndpoint: "https://api.example.org/v1",
    aiModel: "vm-1",
    aiPreset: "other",
    ...(over.s ?? {}),
  };
  return {
    settings: () => s,
    ai: () => ({ provider: s.aiProvider, endpoint: s.aiEndpoint, model: s.aiModel }),
    aiKey: () => ("aiKey" in over ? (over.aiKey?.() ?? null) : "secret-key"),
  };
};

beforeEach(() => {
  setLanguage("en");
  sent.length = 0;
  answers = [];
});

describe("askWithStrips", () => {
  it("sends one request with the strips as data URLs, the fixed system text and the key in the header only", async () => {
    answers = [{ status: 200, json: { choices: [{ message: { content: "{}" } }] } }];
    const r = await askWithStrips(host(), strips);
    expect(r).toEqual({ ok: true, text: "{}", model: "vm-1" });
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0].body) as { messages: { role: string; content: unknown }[]; temperature?: number };
    expect(body.messages[0]).toEqual({ role: "system", content: RECEIPT_INSTRUCTIONS });
    const user = body.messages[1].content as { type: string; image_url?: { url: string }; text?: string }[];
    expect(user.filter((b) => b.type === "image_url")).toHaveLength(2);
    expect(user[0].image_url?.url.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(user.at(-1)?.text).toContain("2 pictures");
    expect(body.temperature).toBe(0);
    expect(sent[0].headers.Authorization).toBe("Bearer secret-key");
    expect(sent[0].body).not.toContain("secret-key");
  });
  it("makes the image block of the Anthropic interface", async () => {
    answers = [{ status: 200, json: { content: [{ type: "text", text: "{}" }] } }];
    await askWithStrips(host({ s: { aiProvider: "anthropic", aiEndpoint: "" } }), strips);
    expect(sent[0].url).toBe("https://api.anthropic.com/v1/messages");
    const body = JSON.parse(sent[0].body) as {
      messages: { content: { type: string; source?: { media_type: string } }[] }[];
    };
    expect(body.messages[0].content[0]).toMatchObject({ type: "image", source: { media_type: "image/jpeg" } });
  });
  it("does not retry: a refusal about temperature, or any error, is one request and a message", async () => {
    answers = [
      { status: 400, json: { error: { message: "temperature is not supported", param: "temperature" } } },
      { status: 200, json: { choices: [{ message: { content: "{}" } }] } },
    ];
    const r = await askWithStrips(host({ s: { aiModel: "vm-once" } }), strips);
    expect(r.ok).toBe(false);
    expect(sent).toHaveLength(1);
  });
  it("remembers a refusal of temperature for the next click, and still sends nothing twice", async () => {
    const own = host({ s: { aiModel: "reasoner-1" } });
    answers = [{ status: 400, json: { error: { message: "temperature unsupported", param: "temperature" } } }];
    await askWithStrips(own, strips);
    expect(sent).toHaveLength(1);
    answers = [{ status: 200, json: { choices: [{ message: { content: "{}" } }] } }];
    await askWithStrips(own, strips);
    expect(sent).toHaveLength(2);
    expect("temperature" in (JSON.parse(sent[1].body) as object)).toBe(false);
  });
  it("asks for 8192 output tokens on the Anthropic interface", async () => {
    answers = [{ status: 200, json: { content: [{ type: "text", text: "{}" }] } }];
    await askWithStrips(host({ s: { aiProvider: "anthropic", aiEndpoint: "" } }), strips);
    expect((JSON.parse(sent[0].body) as { max_tokens: number }).max_tokens).toBe(8192);
  });
  it("says so when the answer was cut off at the output limit, on both interfaces, without a second request", async () => {
    answers = [{ status: 200, json: { content: [{ type: "text", text: '{"lines": [' }], stop_reason: "max_tokens" } }];
    const a = await askWithStrips(host({ s: { aiProvider: "anthropic", aiEndpoint: "" } }), strips);
    expect(!a.ok && a.message).toContain("cut off");
    answers = [{ status: 200, json: { choices: [{ finish_reason: "length", message: { content: '{"lines": [' } }] } }];
    const o = await askWithStrips(host(), strips);
    expect(!o.ok && o.message).toContain("cut off");
    expect(sent).toHaveLength(2);
  });
  it("says there is no connection", async () => {
    const r = await askWithStrips(host(), strips);
    expect(r.ok).toBe(false);
    expect(sent).toHaveLength(1);
  });
});

describe("visionInfo", () => {
  it("is ready with a model and a key, and names the provider by its preset or its host", () => {
    expect(visionInfo(host())).toEqual({ state: "ready", provider: "api.example.org", model: "vm-1", unsure: true });
    const gemini = visionInfo(
      host({
        s: { aiEndpoint: "https://generativelanguage.googleapis.com/v1beta/openai", aiPreset: "gemini", aiModel: "g" },
      }),
    );
    expect([gemini.state, gemini.provider, gemini.unsure]).toEqual(["ready", "Google Gemini", false]);
  });
  it("is none without a key where one is needed, and without a model", () => {
    const cloud = { aiEndpoint: "https://api.openai.com/v1", aiPreset: "openai" };
    expect(visionInfo(host({ s: cloud, aiKey: () => null })).state).toBe("none");
    expect(visionInfo(host({ s: { ...cloud, aiModel: " " } })).state).toBe("none");
  });
  it("is no-images for a text model of Groq", () => {
    const groq = { aiEndpoint: "https://api.groq.com/openai/v1", aiPreset: "groq", aiModel: "openai/gpt-oss-120b" };
    expect(visionInfo(host({ s: groq })).state).toBe("no-images");
  });
});

describe("receiptVision", () => {
  it("fails the strips of a picture the platform cannot decode, and of a PDF it cannot draw, without a request", async () => {
    const v = receiptVision(host());
    expect(await v.strips({ kind: "image", data: new ArrayBuffer(8) })).toEqual({ ok: false, reason: "decode" });
    expect(await v.strips({ kind: "pdf", data: new ArrayBuffer(8) })).toEqual({ ok: false, reason: "pdfDraw" });
    expect(sent).toHaveLength(0);
  });
});
