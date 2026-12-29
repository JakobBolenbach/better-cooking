import { describe, expect, it } from "vitest";
import { pictureFit, wholeModuleScale } from "../src/cardSize";
import {
  clampZoom,
  clipBottom,
  doubleTap,
  isDoubleTap,
  isTap,
  keyZoom,
  NO_ZOOM,
  panBy,
  pinch,
  wheelScale,
  zoomAt,
  zoomKeyAllowed,
  zoomTo,
  type ZoomFrame,
} from "../src/cardZoom";

const PORTRAIT = { width: 600, height: 900 };
const LANDSCAPE = { width: 900, height: 600 };

describe("pictureFit", () => {
  const wide = { width: 700, height: 300 };
  const tall = { width: 358, height: 700 };

  it("turns a portrait picture on a phone in landscape and uses the long side", () => {
    expect(pictureFit(PORTRAIT, wide, true)).toEqual({ turned: true, width: 450, height: 300 });
  });

  it("is larger turned than upright in the same box", () => {
    const turned = pictureFit(PORTRAIT, wide, true);
    const upright = pictureFit(PORTRAIT, wide, false);
    expect(turned.width * turned.height).toBeGreaterThan(upright.width * upright.height);
  });

  it("leaves a landscape picture and a square one as they are", () => {
    expect(pictureFit(LANDSCAPE, wide, true)).toEqual({ turned: false, width: 450, height: 300 });
    expect(pictureFit({ width: 500, height: 500 }, wide, true).turned).toBe(false);
  });

  it("leaves a portrait picture in portrait as it is", () => {
    expect(pictureFit(PORTRAIT, tall, false)).toEqual({ turned: false, width: 358, height: 537 });
  });

  it("never makes a picture larger than itself", () => {
    expect(pictureFit({ width: 100, height: 200 }, wide, true)).toEqual({ turned: true, width: 200, height: 100 });
  });
});

describe("wholeModuleScale", () => {
  it("gives a scale at which a module is a whole number of device pixels", () => {
    for (const devicePx of [12, 9, 6.75, 4]) {
      for (const scale of [1.2, 1.5, 2.5, 3.3, 4]) {
        const even = wholeModuleScale(scale, devicePx, 4);
        expect(even * devicePx).toBeCloseTo(Math.round(even * devicePx), 9);
        expect(even).toBeLessThanOrEqual(4);
        expect(Math.abs(even - scale)).toBeLessThanOrEqual(1 / devicePx);
      }
    }
  });

  it("stays unzoomed near 1 and never goes above the maximum", () => {
    expect(wholeModuleScale(1.02, 12, 4)).toBe(1);
    expect(wholeModuleScale(0.5, 2.7, 4)).toBe(1);
    expect(wholeModuleScale(4, 6.9, 4)).toBeCloseTo(27 / 6.9, 9);
  });
});

/** A code of 300 x 100 centered in a view of 400 x 400. */
const frame: ZoomFrame = {
  view: { width: 400, height: 400 },
  content: { left: 50, top: 150, width: 300, height: 100 },
};
/** Where a point of the content (from its own corner) is shown. */
const shown = (z: typeof NO_ZOOM, x: number, y: number) => ({
  x: frame.content.left + z.x + x * z.scale,
  y: frame.content.top + z.y + y * z.scale,
});

describe("zoom state", () => {
  it("keeps the scale between 1 and 4", () => {
    expect(clampZoom({ scale: 9, x: 0, y: 0 }, frame).scale).toBe(4);
    expect(clampZoom({ scale: 0.3, x: 50, y: 50 }, frame)).toEqual(NO_ZOOM);
  });

  it("keeps the point under the finger", () => {
    const at = { x: 260, y: 210 };
    const z = zoomAt(NO_ZOOM, frame, at, 2);
    expect(shown(z, at.x - 50, at.y - 150)).toEqual(at);
  });

  it("zooms in at the tapped point and back out on a double tap", () => {
    const at = { x: 200, y: 200 };
    const z = doubleTap(NO_ZOOM, frame, at);
    expect(z.scale).toBe(2.5);
    expect(shown(z, 150, 50)).toEqual(at);
    expect(doubleTap(z, frame, at)).toEqual(NO_ZOOM);
  });

  it("does not pan an unzoomed code", () => {
    expect(panBy(NO_ZOOM, frame, 100, 100)).toEqual(NO_ZOOM);
  });

  it("shows no gap at the edges of content larger than the view", () => {
    const z = zoomAt(NO_ZOOM, frame, { x: 200, y: 200 }, 4);
    expect(shown(panBy(z, frame, 5000, 0), 0, 0).x).toBe(0);
    expect(shown(panBy(z, frame, -5000, 0), 300, 0).x).toBe(400);
  });

  it("keeps content smaller than the view inside it", () => {
    const z = zoomAt(NO_ZOOM, frame, { x: 200, y: 200 }, 2);
    expect(shown(panBy(z, frame, 0, 5000), 0, 100).y).toBe(400);
    expect(shown(panBy(z, frame, 0, -5000), 0, 0).y).toBe(0);
  });

  it("zooms and moves with two fingers", () => {
    const from = { mid: { x: 200, y: 200 }, distance: 100 };
    const z = pinch(NO_ZOOM, frame, from, { mid: { x: 220, y: 200 }, distance: 200 });
    expect(z.scale).toBe(2);
    expect(shown(z, 150, 50)).toEqual({ x: 220, y: 200 });
    expect(pinch(NO_ZOOM, frame, from, { mid: from.mid, distance: 10 })).toEqual(NO_ZOOM);
  });

  it("zooms with + and - and resets with 0", () => {
    const z = keyZoom(NO_ZOOM, frame, "+")!;
    expect(z.scale).toBe(1.5);
    expect(keyZoom(z, frame, "=")!.scale).toBe(2.25);
    expect(keyZoom(z, frame, "-")).toEqual(NO_ZOOM);
    expect(keyZoom(z, frame, "0")).toEqual(NO_ZOOM);
    expect(keyZoom(z, frame, "a")).toBeNull();
    expect(zoomKeyAllowed({ ctrlKey: true, metaKey: false, altKey: false })).toBe(false);
  });

  it("zooms in with the wheel up and out with the wheel down", () => {
    const up = wheelScale(1, -100);
    expect(up).toBeGreaterThan(1.2);
    expect(wheelScale(up, 100)).toBeCloseTo(1, 9);
    expect(wheelScale(1, 5000)).toBe(1);
    expect(wheelScale(1, -5000)).toBe(4);
  });

  it("ends keys, double tap and pinch on whole device pixels per module of a barcode", () => {
    const bars: ZoomFrame = { ...frame, devicePx: 9 };
    const at = { x: 200, y: 200 };
    const whole = (scale: number) => expect(scale * 9).toBeCloseTo(Math.round(scale * 9), 9);
    let z = NO_ZOOM;
    for (let i = 0; i < 4; i++) {
      const next = keyZoom(z, bars, "+")!;
      expect(next.scale).toBeGreaterThan(z.scale - 1e-9);
      whole((z = next).scale);
    }
    for (let i = 0; i < 6; i++) whole((z = keyZoom(z, bars, "-")!).scale);
    expect(z).toEqual(NO_ZOOM);
    whole(doubleTap(NO_ZOOM, bars, at).scale);
    const loose = pinch(NO_ZOOM, bars, { mid: at, distance: 100 }, { mid: at, distance: 123 });
    expect(loose.scale).toBeCloseTo(1.23, 9);
    expect(zoomTo(loose, bars, at, loose.scale).scale).toBeCloseTo(11 / 9, 9);
  });

  it("cuts the zoomed content off above the number under it", () => {
    const short: ZoomFrame = { view: { width: 400, height: 260 }, content: frame.content };
    expect(clipBottom(NO_ZOOM, short)).toBe(0);
    // Twice the height 100 from top 150 ends at 350: 90 px below the view, 45 px of the content.
    expect(clipBottom({ scale: 2, x: 0, y: 0 }, short)).toBe(45);
    expect(clipBottom({ scale: 2, x: 0, y: -100 }, short)).toBe(0);
  });

  it("tells a tap from a drag and a double tap from two taps", () => {
    const down = { x: 10, y: 10, time: 1000 };
    expect(isTap(down, { x: 14, y: 12, time: 1100 })).toBe(true);
    expect(isTap(down, { x: 40, y: 10, time: 1100 })).toBe(false);
    expect(isTap(down, { x: 10, y: 10, time: 1800 })).toBe(false);
    expect(isDoubleTap(down, { x: 20, y: 15, time: 1250 })).toBe(true);
    expect(isDoubleTap(down, { x: 20, y: 15, time: 1600 })).toBe(false);
    expect(isDoubleTap(down, { x: 90, y: 15, time: 1200 })).toBe(false);
    expect(isDoubleTap(null, down)).toBe(false);
  });
});
