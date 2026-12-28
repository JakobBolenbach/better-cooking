import { describe, expect, it } from "vitest";
import { encodeCode128, encodeEan13, encodeEan8, barcodeGeometry, type BarcodeResult } from "../src/barcode";
import { barSize, qrSize } from "../src/cardSize";
import { encodeQr, qrGeometry } from "../src/qrModel";

const modules = (r: BarcodeResult): number => {
  if (!r.ok) throw new Error(r.message);
  return barcodeGeometry(r.model).width;
};
const EAN13 = modules(encodeEan13("4006381333931"));
const EAN8 = modules(encodeEan8("12345670"));
const C128_SHORT = modules(encodeCode128("1234567890123456"));
const C128_LONG = modules(encodeCode128("PAKET 2026-0042"));

describe("barSize", () => {
  it("takes whole px per module in portrait", () => {
    expect(EAN13).toBe(113);
    expect(barSize({ width: 358, height: 600, modules: EAN13, side: false })).toEqual({ module: 3, bar: 180 });
    expect(barSize({ width: 358, height: 600, modules: EAN8, side: false })).toEqual({ module: 4, bar: 240 });
  });

  it("gives a phone in landscape 4 px per module, never more", () => {
    for (const width of [519, 610, 696])
      expect(barSize({ width, height: 299, modules: EAN13, side: true })).toEqual({ module: 4, bar: 240 });
    expect(barSize({ width: 696, height: 299, modules: EAN8, side: true })).toEqual({ module: 4, bar: 240 });
    expect(barSize({ width: 519, height: 299, modules: C128_SHORT, side: true }).module).toBe(3);
  });

  it("is not smaller than the 640 px of before on a large screen, up to a whole number", () => {
    expect(barSize({ width: 1000, height: 700, modules: EAN13, side: false })).toEqual({ module: 5, bar: 300 });
  });

  it("keeps 40 modules of bar height before it takes wider modules", () => {
    expect(barSize({ width: 696, height: 130, modules: EAN13, side: true })).toEqual({ module: 3, bar: 130 });
  });

  it("fills the width with a long Code 128 rather than go below 2 px", () => {
    expect(C128_LONG).toBeGreaterThan(179);
    const narrow = barSize({ width: 358, height: 600, modules: C128_LONG, side: false });
    expect(narrow.module).toBeCloseTo(358 / C128_LONG);
    expect(narrow.module * C128_LONG).toBeCloseTo(358);
    expect(barSize({ width: 696, height: 299, modules: C128_LONG, side: true }).module).toBe(
      Math.floor(696 / C128_LONG),
    );
  });
});

describe("qrSize", () => {
  const code = encodeQr("LP-0000-1111-2222");
  const side = code.ok ? qrGeometry(code.model).width : 0;

  it("takes whole px per module inside the smaller side", () => {
    expect(side).toBe(33);
    expect(qrSize({ width: 358, height: 500, modules: side })).toBe(10);
    expect(qrSize({ width: 696, height: 343, modules: side })).toBe(10);
    expect(qrSize({ width: 1000, height: 800, modules: side })).toBe(16);
  });

  it("fills the space when a whole number would be below 2 px", () => {
    expect(qrSize({ width: 300, height: 400, modules: 185 })).toBeCloseTo(300 / 185);
  });
});
