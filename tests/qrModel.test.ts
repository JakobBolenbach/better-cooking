// The QR code as data (#413): it encodes a text, and the app's own decoder (jsQR) reads the same text back from its pixels.
// Invented texts only, nothing of a real card.
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { encodeQr, qrGeometry, QR_QUIET } from "../src/qrModel";
import { qrPixels } from "./qrHelper";

const read = (text: string) => {
  const px = qrPixels(text);
  return jsQR(px.data, px.width, px.height)?.data;
};

describe("encodeQr", () => {
  it("makes a square matrix that reads back as the text, also with umlauts and a link", () => {
    for (const text of ["LP-0000-1111-2222", "Müller-Karte 0042", "https://example.invalid/card?id=12345"])
      expect(read(text)).toBe(text);
  });

  it("encodes a long content, up to the 2000 characters of ADR 0017", () => {
    const text = "0123456789".repeat(200);
    expect(read(text)).toBe(text);
  });

  it("gives a reason, never an exception, for no text and for a text too long", () => {
    expect(encodeQr("")).toEqual({ ok: false, reason: "empty" });
    expect(encodeQr("x".repeat(5000))).toEqual({ ok: false, reason: "length" });
  });
});

describe("qrGeometry", () => {
  it("offsets the modules by the quiet zone and runs along the rows", () => {
    const dark = new Set(["0,0", "0,1", "1,1"]);
    const model = { size: 2, dark: (r: number, c: number) => dark.has(`${r},${c}`) };
    expect(qrGeometry(model)).toEqual({
      width: 2 + 2 * QR_QUIET,
      path: `M${QR_QUIET} ${QR_QUIET}h2v1h-2zM${QR_QUIET + 1} ${QR_QUIET + 1}h1v1h-1z`,
    });
  });
});
