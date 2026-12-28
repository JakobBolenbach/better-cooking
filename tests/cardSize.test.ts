import { describe, expect, it } from "vitest";
import { encodeCode128, encodeEan13, encodeEan8, barcodeGeometry, type BarcodeResult } from "../src/barcode";
import { barSize, headerBeside, qrSize } from "../src/cardSize";
import { encodeQr, qrGeometry } from "../src/qrModel";

const modules = (r: BarcodeResult): number => {
  if (!r.ok) throw new Error(r.message);
  return barcodeGeometry(r.model).width;
};
const EAN13 = modules(encodeEan13("4006381333931"));
const EAN8 = modules(encodeEan8("12345670"));
const C128_SHORT = modules(encodeCode128("1234567890123456"));
const C128_LONG = modules(encodeCode128("PAKET 2026-0042"));
const QR = (() => {
  const code = encodeQr("LP-0000-1111-2222");
  return code.ok ? qrGeometry(code.model).width : 0;
})();

/** A phone held upright: the code has the whole width of the screen. */
const upright = (n: number) => ({
  room: { width: 358, height: 600 },
  screen: { width: 358, height: 710, footer: false },
  modules: n,
  phone: false,
});
/** A phone in landscape below Obsidian's header: `height` is what the full screen has, the header stands beside the code. */
const turned = (n: number, height = 240, width = 626) => ({
  room: { width, height: height - 40 },
  screen: { width: width + 124, height, footer: false },
  modules: n,
  phone: true,
});

it("uses the module counts the cases are built on", () => {
  expect([EAN13, EAN8, C128_SHORT, C128_LONG, QR]).toEqual([113, 81, 143, 209, 33]);
});

describe("barSize", () => {
  it.each([EAN13, EAN8, C128_SHORT, C128_LONG])("is as wide as before in portrait (%i modules)", (n) => {
    const size = barSize(upright(n));
    expect(size.module * n).toBeCloseTo(358);
    expect(size.bar).toBe(Math.floor((60 * 358) / n));
  });

  it("keeps the 640 px of before on a large screen", () => {
    const desk = { room: { width: 1200, height: 700 }, screen: { width: 1200, height: 810, footer: false } };
    expect(barSize({ ...desk, modules: EAN13, phone: false }).module * EAN13).toBeCloseTo(640);
  });

  it("takes whole px per module on a phone in landscape, 4 at most", () => {
    expect(barSize(turned(EAN13))).toEqual({ module: 4, bar: 200 });
    expect(barSize(turned(EAN8))).toEqual({ module: 4, bar: 200 });
    expect(barSize(turned(C128_SHORT))).toEqual({ module: 4, bar: 200 });
    expect(barSize(turned(C128_LONG))).toEqual({ module: 2, bar: 120 });
    expect(barSize(turned(EAN13, 240, 431))).toEqual({ module: 3, bar: 180 });
  });

  it("keeps 40 modules of bar height before it takes wider modules", () => {
    expect(barSize(turned(EAN13, 170))).toEqual({ module: 3, bar: 130 });
  });

  it("does not go below the size of before for a whole number", () => {
    // Before: (290 - 48 - 80) / 60 = 2.7 px per module, so 2 px would be a step back: the code fills the width instead.
    expect(barSize(turned(C128_LONG, 290)).module).toBeCloseTo(626 / 209);
  });

  it.each([0, -20, 10])("still draws a code where only %i px of height are left", (height) => {
    const size = barSize({ ...turned(EAN13), room: { width: 626, height } });
    expect(size.module).toBeGreaterThan(1);
    expect(size.bar).toBeGreaterThanOrEqual(48);
  });
});

describe("headerBeside", () => {
  const screen = { width: 750, height: 260, footer: false };
  it("puts the header beside the code where that does not cost size", () => {
    expect(headerBeside(screen, EAN13)).toBe(true);
    expect(headerBeside(screen, C128_LONG)).toBe(true);
    expect(headerBeside(screen, null)).toBe(true);
  });

  it("leaves it above a long Code 128 that would get narrower", () => {
    // 667 x 375 with much height: before 635 / 209 = 3.04 px, beside only 511 / 209 = 2.44 px.
    const small = { width: 635, height: 343, footer: false };
    expect(headerBeside(small, C128_LONG)).toBe(false);
    expect(headerBeside(small, EAN13)).toBe(true);
  });
});

describe("qrSize", () => {
  it("is as large as before in portrait", () => {
    expect(qrSize(upright(QR)) * QR).toBeCloseTo(358);
  });

  it("takes whole px per module on a phone in landscape", () => {
    expect(qrSize(turned(QR))).toBe(6);
  });

  it("does not go below the size of before for a whole number", () => {
    expect(qrSize(turned(QR, 280)) * QR).toBeCloseTo(240);
  });

  it("still draws a code where no height is left", () => {
    expect(qrSize({ ...turned(QR), room: { width: 626, height: 0 } })).toBe(1);
  });
});
