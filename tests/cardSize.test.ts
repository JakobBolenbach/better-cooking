import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { encodeCode128, encodeEan13, encodeEan8, barcodeGeometry, type BarcodeResult } from "../src/barcode";
import { barSize, headerBeside, LAYOUT_VARS, qrSize, type Code } from "../src/cardSize";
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
const upright = (n: number, dpr = 1): Code => ({
  room: { width: 358, height: 600 },
  middle: 680,
  screen: { width: 358, height: 710, footer: false },
  modules: n,
  phone: false,
  dpr,
});
/** A phone in landscape below Obsidian's header: `height` is what the full screen has, the header stands beside the code. */
const turned = (n: number, height = 240, width = 626, dpr = 1): Code => ({
  room: { width, height: height - 40 },
  middle: height,
  screen: { width: width + 124, height, footer: false },
  modules: n,
  phone: true,
  dpr,
});

it("uses the module counts the cases are built on", () => {
  expect([EAN13, EAN8, C128_SHORT, C128_LONG, QR]).toEqual([113, 81, 143, 209, 33]);
});

describe("barSize", () => {
  it.each([EAN13, EAN8, C128_SHORT, C128_LONG])("is as wide as before in portrait (%i modules)", (n) => {
    for (const dpr of [1, 2, 3]) {
      const size = barSize(upright(n, dpr));
      expect(size.module * n).toBeGreaterThanOrEqual(358 - 1e-6);
      expect(size.module * n).toBeCloseTo(358);
    }
  });

  it("keeps the 640 px of before on a large screen", () => {
    const desk = { room: { width: 1200, height: 700 }, middle: 800, dpr: 1 };
    const screen = { width: 1200, height: 810, footer: false };
    expect(barSize({ ...desk, screen, modules: EAN13, phone: false }).module * EAN13).toBeCloseTo(640);
  });

  it("takes whole px per module on a phone in landscape, 4 at most", () => {
    expect(barSize(turned(EAN13))).toEqual({ module: 4, bar: 200 });
    expect(barSize(turned(EAN8))).toEqual({ module: 4, bar: 200 });
    expect(barSize(turned(C128_SHORT))).toEqual({ module: 4, bar: 200 });
    expect(barSize(turned(C128_LONG))).toEqual({ module: 2, bar: 120 });
  });

  it.each([
    [1, 3],
    [2, 3.5],
    [3, 11 / 3],
  ])("snaps to whole device pixels (dpr %i)", (dpr, module) => {
    // 431 px for 113 modules are 3.81 px each.
    expect(barSize(turned(EAN13, 240, 431, dpr)).module).toBeCloseTo(module, 10);
  });

  it.each([1, 2, 3])("never falls below the size of before when it snaps (dpr %i)", (dpr) => {
    // Before: (290 - 48 - 80) / 60 = 2.7 px per module, the room has 626 / 209 = 2.995.
    const module = barSize(turned(C128_LONG, 290, 626, dpr)).module;
    expect(module).toBeGreaterThanOrEqual(2.7);
    expect(module).toBeLessThanOrEqual(626 / 209);
    // Whole device pixels would be 2, 2.5 or 2.67 px here, all below 2.7: the code fills the width instead.
    expect(module).toBeCloseTo(626 / 209);
  });

  it("keeps 40 modules of bar height before it takes wider modules", () => {
    expect(barSize(turned(EAN13, 170))).toEqual({ module: 3, bar: 130 });
  });

  it.each([0, -20, 10])("still draws a code where only %i px of height are left beside the number", (height) => {
    const size = barSize({ ...turned(EAN13), room: { width: 626, height } });
    expect(size.module).toBeGreaterThan(1);
    expect(size.bar).toBe(48);
  });

  it.each([0, 20, 40])("never takes more height than the middle of the screen has (%i px)", (middle) => {
    expect(barSize({ ...turned(EAN13), room: { width: 626, height: -30 }, middle }).bar).toBeLessThanOrEqual(middle);
  });

  it("fits a very short landscape of 568 x 320", () => {
    // About 180 px are left below Obsidian's header and above its bar; beside the column 412 px of width.
    const short: Code = { ...turned(C128_LONG, 180, 412, 2), room: { width: 412, height: 120 } };
    const size = barSize(short);
    expect(size.bar).toBeLessThanOrEqual(120);
    expect(size.module * C128_LONG).toBeLessThanOrEqual(412 + 1e-6);
  });
});

describe("headerBeside", () => {
  const screen = { width: 750, height: 260, footer: false };
  const bar = (n: number) => ({ kind: "barcode", modules: n }) as const;

  it("puts the header beside a code where that does not cost size", () => {
    expect(headerBeside(screen, bar(EAN13))).toBe(true);
    expect(headerBeside(screen, bar(C128_LONG))).toBe(true);
    expect(headerBeside(screen, { kind: "qr", modules: QR })).toBe(true);
    expect(headerBeside(screen, { kind: "photo", width: 1000, height: 630 })).toBe(true);
  });

  it("leaves it above a long Code 128 that would get narrower", () => {
    // 667 x 375 with much height: before 635 / 209 = 3.04 px, beside only 511 / 209 = 2.44 px.
    const small = { width: 635, height: 343, footer: false };
    expect(headerBeside(small, bar(C128_LONG))).toBe(false);
    expect(headerBeside(small, bar(EAN13))).toBe(true);
  });

  it("leaves it above a QR code or a photo that the column would make smaller", () => {
    // A nearly square screen: the width is the limit.
    const narrow = { width: 500, height: 480, footer: false };
    expect(headerBeside(narrow, { kind: "qr", modules: QR })).toBe(false);
    expect(headerBeside(narrow, { kind: "photo", width: 1000, height: 630 })).toBe(false);
    expect(headerBeside(screen, { kind: "photo", width: 3000, height: 400 })).toBe(false);
  });

  it("counts a small photo, which is shown at its own size either way", () => {
    expect(headerBeside(screen, { kind: "photo", width: 200, height: 100 })).toBe(true);
  });

  it("leaves words below the header", () => {
    expect(headerBeside(screen, { kind: "text" })).toBe(false);
  });
});

describe("qrSize", () => {
  it("is as large as before in portrait", () => {
    for (const dpr of [1, 2, 3]) expect(qrSize(upright(QR, dpr)) * QR).toBeCloseTo(358);
  });

  it.each([
    [1, 6],
    [2, 6],
    [3, 6],
  ])("takes whole device pixels per module on a phone in landscape (dpr %i)", (dpr, module) => {
    expect(qrSize(turned(QR, 240, 626, dpr))).toBe(module);
  });

  it("does not go below the size of before for a whole number", () => {
    expect(qrSize(turned(QR, 280)) * QR).toBeCloseTo(240);
  });

  it("keeps 1 px per module where no height is left beside, but never more than the middle has", () => {
    expect(qrSize({ ...turned(QR), room: { width: 626, height: 0 } })).toBe(1);
    expect(qrSize({ ...turned(QR), room: { width: 626, height: 0 }, middle: 11 }) * QR).toBeCloseTo(11);
  });
});

describe("the style sheet of the full screen", () => {
  const css = readFileSync("src/plugin.css", "utf8");
  const rule = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    return at < 0 ? "" : css.slice(at, css.indexOf("\n}", at));
  };

  it.each(Object.keys(LAYOUT_VARS))("takes %s from the sizes of src/cardSize.ts and does not set it", (name) => {
    expect(css).toContain(`var(${name})`);
    expect(css).not.toContain(`${name}:`);
  });

  it("does not clip the focus ring of the cross in the column", () => {
    expect(rule(".quer .rz-kk-voll-kopf")).not.toContain("overflow");
  });

  it("never lets the middle reach over the header", () => {
    expect(rule(".rz-kk-voll-mitte")).toContain("overflow: auto");
  });

  it("makes no words smaller in the column", () => {
    for (const part of ["name", "nummer:not(.gross)", "knopf"])
      expect(rule(`.rz-root .quer .rz-kk-voll-${part}`)).not.toContain("font-size");
  });
});
