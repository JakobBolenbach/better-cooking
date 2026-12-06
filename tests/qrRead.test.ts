// Reading a QR code from a picture (#413, ADR 0017): the browser's detector first, jsQR otherwise. The code is made in the test from an
// invented text; the detector is a stub. No file, no network.
import { describe, expect, it, vi } from "vitest";
import jsQR from "jsqr";
import { cleanQrText, MAX_QR_TEXT, readQr, type DetectorClass, type Readers, type Source } from "../src/qrRead";
import { blankPixels, qrPixels } from "./qrHelper";

const TEXT = "LP-0000-1111-2222";
const source = (px = qrPixels(TEXT), image: unknown = {}): Source => ({ image, pixels: () => px });
const jsqr: Readers["jsqr"] = () => Promise.resolve((d, w, h, o) => jsQR(d, w, h, o));
const detector = (formats: string[], found: { rawValue?: string }[] | Error) => {
  const detect = vi.fn(() => (found instanceof Error ? Promise.reject(found) : Promise.resolve(found)));
  class D {
    static getSupportedFormats = () => Promise.resolve(formats);
    detect = detect;
  }
  return { cls: D as unknown as DetectorClass, detect };
};

describe("readQr with jsQR", () => {
  it("reads a generated code, upright and light on dark", async () => {
    expect(await readQr(source(), { jsqr })).toEqual({ ok: true, text: TEXT });
    expect(await readQr(source(qrPixels(TEXT, 6, { invert: true })), { jsqr })).toEqual({ ok: true, text: TEXT });
  });

  it("reads a code in a larger picture with a margin, and at half size when the full size finds nothing", async () => {
    expect(await readQr(source(qrPixels(TEXT, 4, { pad: 80 })), { jsqr })).toEqual({ ok: true, text: TEXT });
    const half = vi.fn((scale: number) => (scale === 1 ? blankPixels() : qrPixels(TEXT)));
    expect(await readQr({ pixels: half }, { jsqr })).toEqual({ ok: true, text: TEXT });
    expect(half).toHaveBeenCalledTimes(2);
  });

  it("says none for a picture without a code, and failed when the decoder cannot be loaded", async () => {
    expect(await readQr(source(blankPixels()), { jsqr })).toEqual({ ok: false, reason: "none" });
    expect(await readQr(source(), { jsqr: () => Promise.reject(new Error("x")) })).toEqual({
      ok: false,
      reason: "failed",
    });
  });

  it("says none when the pixels cannot be made", async () => {
    expect(await readQr({ pixels: () => null }, { jsqr })).toEqual({ ok: false, reason: "none" });
  });
});

describe("readQr with BarcodeDetector", () => {
  it("takes the detector's text and does not load jsQR", async () => {
    const d = detector(["qr_code", "ean_13"], [{ rawValue: "FROM-DETECTOR" }]);
    const load = vi.fn(jsqr);
    expect(await readQr(source(), { detector: d.cls, jsqr: load })).toEqual({ ok: true, text: "FROM-DETECTOR" });
    expect(load).not.toHaveBeenCalled();
  });

  it("falls back to jsQR when the detector lacks qr_code, finds nothing or throws", async () => {
    for (const d of [
      detector(["ean_13"], [{ rawValue: "NO" }]),
      detector(["qr_code"], []),
      detector(["qr_code"], new Error("broken")),
    ]) {
      expect(await readQr(source(), { detector: d.cls, jsqr })).toEqual({ ok: true, text: TEXT });
    }
  });

  it("says failed, not none, when the detector broke and jsQR finds nothing either", async () => {
    const d = detector(["qr_code"], new Error("broken"));
    expect(await readQr(source(blankPixels()), { detector: d.cls, jsqr })).toEqual({ ok: false, reason: "failed" });
  });
});

describe("the runs of jsQR", () => {
  it("one binarization per run: dark on light at full and half size, light on dark (inverted pixels) last", async () => {
    const calls: string[] = [];
    const spy: Readers["jsqr"] = async () => (d, w, _h, o) => {
      calls.push(`${w}:${o.inversionAttempts}:${d[0]}`);
      return null;
    };
    const px = (scale: number) => blankPixels(scale === 1 ? 100 : 50);
    expect(await readQr({ pixels: px }, { jsqr: spy })).toEqual({ ok: false, reason: "none" });
    expect(calls).toEqual(["100:dontInvert:255", "50:dontInvert:255", "100:dontInvert:0"]);
  });
});

describe("cleanQrText", () => {
  it("keeps the text as read (only spaces at the ends go); a text over the limit is refused, not cut", async () => {
    expect(cleanQrText("a\r\nb\u0007c\u001dd")).toBe("a\r\nb\u0007c\u001dd");
    expect(cleanQrText("  javascript:alert(1) ")).toBe("javascript:alert(1)");
    const long = "x".repeat(MAX_QR_TEXT + 1);
    expect(await readQr({ pixels: () => qrPixels("x") }, { jsqr: async () => () => ({ data: long }) })).toEqual({
      ok: false,
      reason: "long",
    });
  });
});
