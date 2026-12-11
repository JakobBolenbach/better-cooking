// The order of work of the AI route (ADR 0014, route 2) with fakes: no request without an AI that takes pictures, no request when the strips break a cap,
// exactly one request otherwise, no retry, and the answer only as a proposal.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../src/i18n";
import { readWithVision, type ReceiptVision, type VisionInfo, type VisionRun } from "../src/receiptsAi";
import { MAX_STRIPS, MAX_STRIP_BYTES, type Strip } from "../src/receiptStrips";

const ready: VisionInfo = { state: "ready", provider: "Google Gemini", model: "g-1", unsure: false };
const strip = (n = 10) => ({ mime: "image/jpeg" as const, data: new Uint8Array(n) });
const answer = JSON.stringify({ chain: "REWE", date: "2026-12-04", total: 1.5, lines: [{ name: "KIWI", total: 1.5 }] });

type Ask = Extract<VisionRun, { ok: true }>["ask"];

/** A vision whose `ask` is the one of the run opened for the click. */
function fake(over: { ask?: Ask; strips?: ReceiptVision["strips"]; open?: ReceiptVision["open"] } = {}) {
  const ask: Ask = over.ask ?? vi.fn(async (_strips: Strip[]) => ({ ok: true as const, text: answer, model: "g-1" }));
  const v = {
    info: vi.fn((_id?: string) => ready),
    open: vi.fn(over.open ?? ((_id?: string) => ({ ok: true as const, info: ready, ask }))),
    strips: vi.fn(over.strips ?? (async () => ({ ok: true as const, strips: [strip(), strip()] }))),
  } satisfies ReceiptVision;
  return Object.assign(v, { ask: ask as ReturnType<typeof vi.fn> });
}
const what = { kind: "image" as const, data: new ArrayBuffer(4) };

beforeEach(() => setLanguage("en"));

describe("readWithVision", () => {
  it("makes one request with all strips and returns the receipt with the model as parser", async () => {
    const v = fake();
    const r = await readWithVision(v, what, undefined);
    expect(v.ask).toHaveBeenCalledTimes(1);
    expect(v.ask).toHaveBeenCalledWith([strip(), strip()]);
    expect(r.ok && [r.receipt.parser, r.receipt.totalCents]).toEqual(["g-1", 150]);
  });
  it("sends nothing and cuts nothing without an AI, and says what to do", async () => {
    const none = { ...ready, state: "none" as const };
    for (const vision of [undefined, fake({ open: () => ({ ok: true as const, info: none, ask: vi.fn() }) })]) {
      const r = await readWithVision(vision, what, undefined);
      expect(!r.ok && r.message).toContain("own AI");
      if (vision) {
        expect(vision.strips).not.toHaveBeenCalled();
        expect(vision.ask).not.toHaveBeenCalled();
      }
    }
  });
  it("sends nothing to a model that takes no pictures, and names it", async () => {
    const v = fake({
      open: () => ({
        ok: true as const,
        info: { ...ready, state: "no-images" as const, provider: "Groq", model: "m-9" },
        ask: vi.fn(),
      }),
    });
    const r = await readWithVision(v, what, undefined);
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
      const r = await readWithVision(v, what, undefined);
      expect(!r.ok && r.message).toContain(text);
      expect(v.ask).not.toHaveBeenCalled();
    }
    const big = fake({ strips: async () => ({ ok: true, strips: [strip(MAX_STRIP_BYTES + 1)] }) });
    expect((await readWithVision(big, what, undefined)).ok).toBe(false);
    expect(big.ask).not.toHaveBeenCalled();
    const many = fake({
      strips: async () => ({ ok: true, strips: Array.from({ length: MAX_STRIPS + 1 }, () => strip()) }),
    });
    expect((await readWithVision(many, what, undefined)).ok).toBe(false);
    expect(many.ask).not.toHaveBeenCalled();
  });
  it("does not retry a failed request or an answer that is no receipt: one request, a message", async () => {
    const failed = fake({ ask: vi.fn(async () => ({ ok: false as const, message: "Limit reached" })) });
    expect(await readWithVision(failed, what, undefined)).toEqual({ ok: false, message: "Limit reached" });
    expect(failed.ask).toHaveBeenCalledTimes(1);
    const prose = fake({ ask: vi.fn(async () => ({ ok: true as const, text: "I cannot help", model: "m" })) });
    const r = await readWithVision(prose, what, undefined);
    expect(!r.ok && r.message).toContain("not a readable receipt");
    expect(prose.ask).toHaveBeenCalledTimes(1);
  });
  it("shows the reason a model gives for no receipt", async () => {
    const v = fake({ ask: async () => ({ ok: true, text: '{"error": "a landscape"}', model: "m" }) });
    const r = await readWithVision(v, what, undefined);
    expect(!r.ok && r.message).toContain("a landscape");
  });
});

describe("the AI of the click", () => {
  it("opens the AI the user chose, before anything else, and sends to that one", async () => {
    const v = fake();
    await readWithVision(v, what, "bbbbbbbb");
    expect(v.open).toHaveBeenCalledWith("bbbbbbbb");
    expect(v.open.mock.invocationCallOrder[0]).toBeLessThan(v.strips.mock.invocationCallOrder[0]);
  });
  it("sends nothing and says why for a chosen AI that is gone or not ready", async () => {
    const v = fake({ open: () => ({ ok: false, message: "The chosen AI is no longer ready." }) });
    expect(await readWithVision(v, what, "bbbbbbbb")).toEqual({
      ok: false,
      message: "The chosen AI is no longer ready.",
    });
    expect(v.strips).not.toHaveBeenCalled();
    expect(v.ask).not.toHaveBeenCalled();
  });
});
