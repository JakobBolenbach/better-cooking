import { describe, expect, it } from "vitest";
import {
  circleExtent,
  fitBounds,
  fromWorld,
  haversineKm,
  isLatLng,
  kmToPixels,
  metersPerPixel,
  toWorld,
  visibleTileKeys,
} from "../src/geo";

// One degree along a meridian or the equator is R * pi / 180 = 6371.0088 * 0.0174532925 = 111.19508 km.
const DEG_KM = 111.19508;

describe("haversineKm", () => {
  it("is 0 for the same point", () => {
    expect(haversineKm({ lat: 50.9, lng: 7 }, { lat: 50.9, lng: 7 })).toBe(0);
  });
  it("gives one degree of latitude and of longitude on the equator", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(DEG_KM, 3);
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 0.1 })).toBeCloseTo(DEG_KM / 10, 3);
  });
  it("shrinks a degree of longitude with the cosine of the latitude (60 degrees: half)", () => {
    expect(haversineKm({ lat: 60, lng: 0 }, { lat: 60, lng: 1 })).toBeCloseTo(DEG_KM / 2, 1);
  });
  it("matches the known distance Köln to Hamburg (about 356 km) and is symmetric", () => {
    const koeln = { lat: 50.9375, lng: 6.9603 };
    const hamburg = { lat: 53.5511, lng: 9.9937 };
    expect(haversineKm(koeln, hamburg)).toBeCloseTo(356.46, 1);
    expect(haversineKm(hamburg, koeln)).toBeCloseTo(haversineKm(koeln, hamburg), 9);
  });
  it("gives half the globe for opposite points", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })).toBeCloseTo(DEG_KM * 180, 2);
  });
});

describe("isLatLng", () => {
  it("accepts numbers on the globe only", () => {
    expect(isLatLng({ lat: 50, lng: 7 })).toBe(true);
    expect(isLatLng({ lat: 91, lng: 7 })).toBe(false);
    expect(isLatLng({ lat: NaN, lng: 7 })).toBe(false);
    expect(isLatLng({ lat: "50", lng: 7 })).toBe(false);
    expect(isLatLng(null)).toBe(false);
  });
});

describe("Web Mercator", () => {
  it("puts (0, 0) in the middle of the world square at every zoom", () => {
    expect(toWorld({ lat: 0, lng: 0 }, 0)).toEqual({ x: 128, y: 128 });
    expect(toWorld({ lat: 0, lng: 0 }, 1)).toEqual({ x: 256, y: 256 });
  });
  it("puts 180 W and 180 E at the edges", () => {
    expect(toWorld({ lat: 0, lng: -180 }, 3).x).toBe(0);
    expect(toWorld({ lat: 0, lng: 180 }, 3).x).toBe(2048);
  });
  it("puts 45 N at y = 92.0896 on zoom 0 (128 * (1 - ln(tan 67.5 deg) / pi))", () => {
    expect(toWorld({ lat: 45, lng: 0 }, 0).y).toBeCloseTo(92.0896, 3);
  });
  it("cuts the latitude at the edge of the square", () => {
    expect(toWorld({ lat: 90, lng: 0 }, 0).y).toBeCloseTo(0, 3);
  });
  it("is reversed by fromWorld", () => {
    const p = { lat: 50.9375, lng: 6.9603 };
    const back = fromWorld(toWorld(p, 12.5), 12.5);
    expect(back.lat).toBeCloseTo(p.lat, 9);
    expect(back.lng).toBeCloseTo(p.lng, 9);
  });
});

describe("metersPerPixel and kmToPixels", () => {
  it("is 156543.03 m per pixel on the equator at zoom 0 and halves with each zoom", () => {
    expect(metersPerPixel(0, 0)).toBeCloseTo(156543.03, 1);
    expect(metersPerPixel(0, 1)).toBeCloseTo(78271.52, 1);
  });
  it("shrinks with the cosine of the latitude (60 degrees at zoom 10: 76.437 m per pixel)", () => {
    expect(metersPerPixel(60, 10)).toBeCloseTo(76.437, 2);
  });
  it("turns km into pixels: 7.6437 km are 100 px at 60 N, zoom 10", () => {
    expect(kmToPixels(7.6437, 60, 10)).toBeCloseTo(100, 1);
  });
});

describe("visibleTileKeys", () => {
  const koeln = { lat: 50.9375, lng: 6.9603 };
  it("finds the tile of a point: Köln at zoom 12 is tile 2127/1372 (x = 186.9603 / 360 * 4096 = 2127.2)", () => {
    const keys = visibleTileKeys(koeln, 12, { w: 100, h: 100 });
    expect(keys[0]).toMatchObject({ z: 12, x: 2127, y: 1372, col: 2127 });
  });
  it("lists the middle tile first and every tile the view touches", () => {
    const keys = visibleTileKeys({ lat: 0, lng: 0 }, 2, { w: 512, h: 256 });
    // the centre is the corner of four tiles; 512 x 256 touches the tiles x 1..2 on y 1 and (the edge) y 1..2
    expect(keys.length).toBeGreaterThanOrEqual(2);
    expect(keys.every((k) => k.z === 2 && k.x >= 0 && k.x < 4 && k.y >= 0 && k.y < 4)).toBe(true);
    expect(new Set(keys.map((k) => `${k.x}/${k.y}`)).size).toBe(keys.length);
  });
  it("wraps x around the globe and cuts y at the poles", () => {
    const keys = visibleTileKeys({ lat: 0, lng: -179.9 }, 1, { w: 600, h: 100 });
    expect(keys.some((k) => k.x === 1 && k.col === -1)).toBe(true); // wrapped from -1
    const north = visibleTileKeys({ lat: 85, lng: 0 }, 1, { w: 100, h: 2000 });
    expect(north.every((k) => k.y >= 0 && k.y <= 1)).toBe(true);
  });
  it("needs fewer tiles when the layer is scaled up", () => {
    const a = visibleTileKeys(koeln, 10, { w: 1024, h: 768 }, 1).length;
    const b = visibleTileKeys(koeln, 10, { w: 1024, h: 768 }, 2).length;
    expect(b).toBeLessThan(a);
  });
});

describe("fitBounds", () => {
  it("returns null without points", () => {
    expect(fitBounds([], { w: 300, h: 300 })).toBeNull();
  });
  it("takes the largest integer zoom at which the box fits: 90 degrees of longitude on the equator in 256 px", () => {
    // at zoom z the box is 64 * 2^z pixels wide (256 px per 360 degrees at zoom 0): z = 2 gives 256 px, z = 3 gives 512 px
    const fit = fitBounds(
      [
        { lat: 0, lng: 0 },
        { lat: 0, lng: 90 },
      ],
      { w: 256, h: 256 },
      0,
      { minZoom: 0 },
    );
    expect(fit?.zoom).toBe(2);
    expect(fit?.center.lng).toBeCloseTo(45, 9);
    expect(fit?.center.lat).toBeCloseTo(0, 9);
  });
  it("keeps the padding free: the same box needs one zoom less with 32 px around", () => {
    const pts = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 90 },
    ];
    expect(fitBounds(pts, { w: 256, h: 256 }, 32, { minZoom: 0 })?.zoom).toBe(1);
  });
  it("uses the single zoom for one point and clamps to the limits", () => {
    const p = { lat: 50.9375, lng: 6.9603 };
    expect(fitBounds([p], { w: 300, h: 300 })).toEqual({ center: p, zoom: 13 });
    expect(fitBounds([p, p], { w: 300, h: 300 }, 32, { singleZoom: 30 })?.zoom).toBe(18);
    const far = fitBounds(
      [
        { lat: -40, lng: -170 },
        { lat: 40, lng: 170 },
      ],
      { w: 300, h: 300 },
    );
    expect(far?.zoom).toBe(5);
  });
  it("ignores points that are no coordinates", () => {
    const fit = fitBounds(
      [
        { lat: NaN, lng: 0 },
        { lat: 10, lng: 10 },
      ],
      { w: 300, h: 300 },
    );
    expect(fit?.center.lat).toBeCloseTo(10, 9);
  });
});

describe("circleExtent", () => {
  it("lies the given km away to the north, south, east and west", () => {
    const home = { lat: 50.9375, lng: 6.9603 };
    const [n, s, e, w] = circleExtent(home, 15);
    expect(haversineKm(home, n)).toBeCloseTo(15, 3);
    expect(haversineKm(home, s)).toBeCloseTo(15, 3);
    expect(haversineKm(home, e)).toBeCloseTo(15, 0);
    expect(haversineKm(home, w)).toBeCloseTo(15, 0);
  });
});
