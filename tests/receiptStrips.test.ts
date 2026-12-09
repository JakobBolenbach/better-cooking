// The strips of a picture of a receipt (ADR 0014, route 2): where it is cut, the caps (8 strips, 4 MB a strip, 12 MB a request) and that every picture is closed.
import { describe, expect, it, vi } from "vitest";
import {
  MAX_REQUEST_BYTES,
  MAX_STRIPS,
  MAX_STRIP_BYTES,
  STRIP_HEIGHT,
  planBands,
  stripsOf,
  withinCaps,
  type Raster,
} from "../src/receiptStrips";

const raster = (
  width: number,
  height: number,
  size: (q: number) => number = () => 1000,
): Raster & { closed: () => boolean; cuts: number[][] } => {
  let closed = false;
  const cuts: number[][] = [];
  return {
    width,
    height,
    cuts,
    cut: async (top, h, w, q) => (cuts.push([top, h, w, q]), new Uint8Array(size(q))),
    close: () => void (closed = true),
    closed: () => closed,
  };
};

describe("planBands", () => {
  it("makes one band for a short picture and none for an empty one", () => {
    expect(planBands(800, 1000)).toEqual([{ top: 0, height: 1000 }]);
    expect(planBands(0, 100)).toEqual([]);
  });
  it("overlaps neighbours by 100 px and covers the whole height", () => {
    const b = planBands(1000, 3000);
    expect(b.map((x) => x.top)).toEqual([0, 1100, 2200]);
    expect(b[0].top + b[0].height - b[1].top).toBe(100);
    expect(b.at(-1)!.top + b.at(-1)!.height).toBe(3000);
  });
  it("fits the longest known image (1000 x 7900 px) in exactly the strip cap", () => {
    const b = planBands(1000, 7900);
    expect(b).toHaveLength(MAX_STRIPS);
    expect(b.at(-1)!.top + b.at(-1)!.height).toBe(7900);
    expect(b.every((x) => x.height <= STRIP_HEIGHT)).toBe(true);
  });
  it("scales a wide picture down to the strip width before it counts the strips and never enlarges a small one", () => {
    expect(planBands(2000, 4000).length).toBe(planBands(1000, 2000).length);
    expect(planBands(500, 2400)[0].height).toBe(1200);
  });
});

describe("stripsOf", () => {
  it("cuts every band at the strip width, in order, and closes the picture", async () => {
    const r = raster(2000, 2400);
    const out = await stripsOf([r]);
    expect(out.ok && out.strips.length).toBe(planBands(2000, 2400).length);
    expect(r.cuts.every((c) => c[2] === 1000 && c[3] === 0.9)).toBe(true);
    expect(r.closed()).toBe(true);
  });
  it("refuses a picture that needs more than 8 strips, before it cuts anything", async () => {
    const r = raster(1000, 9000);
    expect(await stripsOf([r])).toEqual({ ok: false, reason: "tooTall" });
    expect(r.cuts).toEqual([]);
    expect(r.closed()).toBe(true);
  });
  it("counts the strips of all pages of a PDF together", async () => {
    const pages = [1, 2, 3, 4, 5].map(() => raster(1000, 1700));
    expect(await stripsOf(pages)).toEqual({ ok: false, reason: "tooTall" });
  });
  it("makes a strip over 4 MB again with the lower quality, and refuses it if that is still too big", async () => {
    const lower = raster(1000, 1000, (q) => (q > 0.8 ? MAX_STRIP_BYTES + 1 : 1000));
    const ok = await stripsOf([lower]);
    expect(ok.ok).toBe(true);
    expect(lower.cuts.map((c) => c[3])).toEqual([0.9, 0.7]);
    expect(await stripsOf([raster(1000, 1000, () => MAX_STRIP_BYTES + 1)])).toEqual({ ok: false, reason: "tooBig" });
  });
  it("refuses a request over 12 MB in all", async () => {
    expect(await stripsOf([raster(1000, 7000, () => 3_900_000)])).toEqual({ ok: false, reason: "tooBig" });
  });
  it("reports a platform that cannot cut, and an empty picture", async () => {
    const dead = { ...raster(1000, 1000), cut: async () => undefined };
    expect(await stripsOf([dead])).toEqual({ ok: false, reason: "decode" });
    expect(await stripsOf([raster(0, 0)])).toEqual({ ok: false, reason: "empty" });
  });
  it("closes the pictures also when the work throws", async () => {
    const r = { ...raster(1000, 1000), cut: vi.fn().mockRejectedValue(new Error("boom")) };
    await expect(stripsOf([r])).rejects.toThrow("boom");
    expect(r.closed()).toBe(true);
  });
});

describe("withinCaps", () => {
  const strip = (n: number) => ({ mime: "image/jpeg" as const, data: new Uint8Array(n) });
  it("holds the three caps and refuses nothing at all", () => {
    expect(withinCaps([strip(10)])).toBe(true);
    expect(withinCaps([])).toBe(false);
    expect(withinCaps(Array.from({ length: 9 }, () => strip(10)))).toBe(false);
    expect(withinCaps([strip(MAX_STRIP_BYTES + 1)])).toBe(false);
    expect(withinCaps([1, 2, 3, 4].map(() => strip(MAX_REQUEST_BYTES / 3)))).toBe(false);
  });
});
