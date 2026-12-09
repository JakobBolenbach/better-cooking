// The order of work of the AI route (ADR 0014, route 2) with fakes: no request without an AI that takes pictures, no request when the strips break a cap,
// exactly one request otherwise, no retry, and the answer only as a proposal.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../src/i18n";
import { readWithVision, type ReceiptVision, type VisionInfo } from "../src/receiptsAi";
import { MAX_STRIPS, MAX_STRIP_BYTES, type Strip } from "../src/receiptStrips";

const ready: VisionInfo = { state: "ready", provider: "Google Gemini", model: "g-1", unsure: false };
const strip = (n = 10) => ({ mime: "image/jpeg" as const, data: new Uint8Array(n) });
const answer = JSON.stringify({ chain: "REWE", date: "2026-12-04", total: 1.5, lines: [{ name: "KIWI", total: 1.5 }] });

function fake(over: Partial<ReceiptVision> = {}) {
  const v = {
    info: vi.fn(() => ready),
    strips: vi.fn(async () => ({ ok: true as const, strips: [strip(), strip()] })),
    ask: vi.fn(async (_strips: Strip[]) => ({ ok: true as const, text: answer, model: "g-1" })),
    ...over,
  };
  return v satisfies ReceiptVision;
}
const what = { kind: "image" as const, data: new ArrayBuffer(4) };

beforeEach(() => setLanguage("en"));

describe("readWithVision", () => {
  it("makes one request with all strips and returns the receipt with the model as parser", async () => {
    const v = fake();
    const r = await readWithVision(v, what);
    expect(v.ask).toHaveBeenCalledTimes(1);
    expect(v.ask).toHaveBeenCalledWith([strip(), strip()]);
    expect(r.ok && [r.receipt.parser, r.receipt.totalCents]).toEqual(["g-1", 150]);
  });
  it("sends nothing and cuts nothing without an AI, and says what to do", async () => {
    for (const vision of [undefined, fake({ info: () => ({ ...ready, state: "none" }) })]) {
      const r = await readWithVision(vision, what);
      expect(!r.ok && r.message).toContain("own AI");
      if (vision) {
        expect(vision.strips).not.toHaveBeenCalled();
        expect(vision.ask).not.toHaveBeenCalled();
      }
    }
  });
  it("sends nothing to a model that takes no pictures, and names it", async () => {
    const v = fake({ info: () => ({ ...ready, state: "no-images", provider: "Groq", model: "m-9" }) });
    const r = await readWithVision(v, what);
    expect(!r.ok && r.message).toContain("m-9 at Groq does not take pictures");
    expect(v.ask).not.toHaveBeenCalled();
  });
  it("sends nothing when the strips cannot be made or break a cap, with the reason", async () => {
    const reasons = {
      tooTall: "more than 8 strips",
      tooBig: "still too big",
      decode: "could not be read here",
      pdfDraw: "could not be drawn",
    } as const;
    for (const [reason, text] of Object.entries(reasons)) {
      const v = fake({ strips: async () => ({ ok: false, reason: reason as keyof typeof reasons }) });
      const r = await readWithVision(v, what);
      expect(!r.ok && r.message).toContain(text);
      expect(v.ask).not.toHaveBeenCalled();
    }
    const big = fake({ strips: async () => ({ ok: true, strips: [strip(MAX_STRIP_BYTES + 1)] }) });
    expect((await readWithVision(big, what)).ok).toBe(false);
    expect(big.ask).not.toHaveBeenCalled();
    const many = fake({
      strips: async () => ({ ok: true, strips: Array.from({ length: MAX_STRIPS + 1 }, () => strip()) }),
    });
    expect((await readWithVision(many, what)).ok).toBe(false);
    expect(many.ask).not.toHaveBeenCalled();
  });
  it("does not retry a failed request or an answer that is no receipt: one request, a message", async () => {
    const failed = fake({ ask: vi.fn(async () => ({ ok: false as const, message: "Limit reached" })) });
    expect(await readWithVision(failed, what)).toEqual({ ok: false, message: "Limit reached" });
    expect(failed.ask).toHaveBeenCalledTimes(1);
    const prose = fake({ ask: vi.fn(async () => ({ ok: true as const, text: "I cannot help", model: "m" })) });
    const r = await readWithVision(prose, what);
    expect(!r.ok && r.message).toContain("not a readable receipt");
    expect(prose.ask).toHaveBeenCalledTimes(1);
  });
  it("shows the reason a model gives for no receipt", async () => {
    const v = fake({ ask: async () => ({ ok: true, text: '{"error": "a landscape"}', model: "m" }) });
    const r = await readWithVision(v, what);
    expect(!r.ok && r.message).toContain("a landscape");
  });
});
