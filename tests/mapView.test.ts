import { describe, expect, it } from "vitest";
import {
  chainColors,
  chainInitials,
  routeNumbers,
  panBy,
  pinchZoom,
  project,
  tilePlacements,
  unproject,
  zoomAt,
  PIN_COLORS,
} from "../src/mapView";

const size = { w: 512, h: 512 };

describe("project and unproject", () => {
  it("puts the centre in the middle of the box", () => {
    const view = { center: { lat: 50.9375, lng: 6.9603 }, zoom: 12 };
    const p = project(view, size, view.center);
    expect(p.x).toBeCloseTo(256, 9);
    expect(p.y).toBeCloseTo(256, 9);
  });
  it("puts a point 0.1 degree east of the equator 0.1/360 * 256 * 2^z pixels right of the centre", () => {
    const view = { center: { lat: 0, lng: 0 }, zoom: 4 };
    // 256 * 16 = 4096 px around the globe: 0.1 degree = 1.1378 px
    expect(project(view, size, { lat: 0, lng: 0.1 }).x).toBeCloseTo(256 + 1.1378, 3);
  });
  it("is reversed by unproject", () => {
    const view = { center: { lat: 50.9375, lng: 6.9603 }, zoom: 11.3 };
    const g = unproject(view, size, { x: 100, y: 400 });
    const back = project(view, size, g);
    expect(back.x).toBeCloseTo(100, 6);
    expect(back.y).toBeCloseTo(400, 6);
  });
});

describe("panBy", () => {
  it("moves the map with the finger: dragging right brings the western part into view", () => {
    const view = { center: { lat: 0, lng: 0 }, zoom: 2 };
    const moved = panBy(view, 100, 0);
    expect(moved.center.lng).toBeLessThan(0);
    expect(project(moved, size, { lat: 0, lng: 0 }).x).toBeCloseTo(256 + 100, 6);
  });
  it("keeps the centre on the globe: x wraps, y stops at the poles", () => {
    const view = { center: { lat: 0, lng: 179 }, zoom: 1 };
    expect(panBy(view, -200, 0).center.lng).toBeLessThan(0);
    expect(panBy({ center: { lat: 80, lng: 0 }, zoom: 1 }, 0, 10_000).center.lat).toBeCloseTo(85.0511, 3);
  });
});

describe("zoomAt", () => {
  it("keeps the point under the cursor in place", () => {
    const view = { center: { lat: 50.9375, lng: 6.9603 }, zoom: 10 };
    const pt = { x: 400, y: 120 };
    const geo = unproject(view, size, pt);
    const z = zoomAt(view, size, pt, 11);
    expect(z.zoom).toBe(11);
    const back = project(z, size, geo);
    expect(back.x).toBeCloseTo(400, 6);
    expect(back.y).toBeCloseTo(120, 6);
  });
  it("clamps the zoom to 5..18", () => {
    const view = { center: { lat: 50, lng: 7 }, zoom: 6 };
    expect(zoomAt(view, size, { x: 0, y: 0 }, 2).zoom).toBe(5);
    expect(zoomAt(view, size, { x: 0, y: 0 }, 30).zoom).toBe(18);
  });
  it("zooming in on the middle keeps the centre", () => {
    const view = { center: { lat: 50, lng: 7 }, zoom: 8 };
    const z = zoomAt(view, size, { x: 256, y: 256 }, 9);
    expect(z.center.lat).toBeCloseTo(50, 9);
    expect(z.center.lng).toBeCloseTo(7, 9);
  });
});

describe("pinchZoom", () => {
  it("adds one level when the fingers move twice as far apart and takes one off when they halve", () => {
    expect(pinchZoom(10, 100, 200)).toBeCloseTo(11, 9);
    expect(pinchZoom(10, 100, 50)).toBeCloseTo(9, 9);
    expect(pinchZoom(10, 100, 100)).toBe(10);
  });
  it("stays within the limits and survives a zero distance", () => {
    expect(pinchZoom(17.5, 10, 1000)).toBe(18);
    expect(pinchZoom(5.5, 1000, 10)).toBe(5);
    expect(pinchZoom(10, 0, 50)).toBe(10);
  });
});

describe("tilePlacements", () => {
  it("places 256 px tiles at rest: centre (0,0) at zoom 5 in 512 x 512, tile 16/16 starts at the middle", () => {
    const { zoom, tiles } = tilePlacements({ center: { lat: 0, lng: 0 }, zoom: 5 }, size);
    expect(zoom).toBe(5);
    const t = tiles.find((x) => x.key.x === 16 && x.key.y === 16)!;
    expect(t).toMatchObject({ left: 256, top: 256, width: 256, height: 256 });
    const t0 = tiles.find((x) => x.key.x === 15 && x.key.y === 15)!;
    expect(t0).toMatchObject({ left: 0, top: 0, width: 256, height: 256 });
  });
  it("scales the layer between two levels: zoom 5.5 uses level 6 scaled by 2^-0.5", () => {
    const { zoom, tiles } = tilePlacements({ center: { lat: 0, lng: 0 }, zoom: 5.5 }, size);
    expect(zoom).toBe(6);
    expect(tiles[0].width).toBeCloseTo(256 * 2 ** -0.5, 0);
  });
  it("leaves no seam: each tile ends where its neighbour starts, also at a device pixel ratio of 3", () => {
    const { tiles } = tilePlacements({ center: { lat: 50.9375, lng: 6.9603 }, zoom: 12.37 }, { w: 390, h: 300 }, 3);
    for (const a of tiles)
      for (const b of tiles)
        if (a.key.y === b.key.y && b.key.x === a.key.x + 1) expect(a.left + a.width).toBeCloseTo(b.left, 9);
    for (const t of tiles) expect(Math.abs(t.left * 3 - Math.round(t.left * 3))).toBeLessThan(1e-9);
  });
  it("lists only tiles of the view", () => {
    const { tiles } = tilePlacements({ center: { lat: 50.9375, lng: 6.9603 }, zoom: 12 }, { w: 390, h: 300 });
    expect(tiles.length).toBeLessThanOrEqual(12);
    expect(tiles.every((t) => t.left < 390 && t.top < 300 && t.left + t.width > 0 && t.top + t.height > 0)).toBe(true);
  });
});

describe("pins", () => {
  it("gives each chain its own colour, in alphabetical order", () => {
    const m = chainColors(["Penny", "Aldi Nord", "Lidl", "Penny"]);
    expect([...m.keys()]).toEqual(["Aldi Nord", "Lidl", "Penny"]);
    expect(m.get("Aldi Nord")).toBe(PIN_COLORS[0]);
    expect(new Set(m.values()).size).toBe(3);
  });
  it("takes the first letter of up to two words", () => {
    expect(chainInitials("Aldi Nord")).toBe("AN");
    expect(chainInitials("Aldi Süd")).toBe("AS");
    expect(chainInitials("Lidl")).toBe("L");
    expect(chainInitials("  ")).toBe("?");
    expect(chainInitials("a b c")).toBe("AB");
  });
});

describe("routeNumbers", () => {
  const stop = (id: string, used = true, lat = 50.9, lng = 6.9) => ({ id, used, lat, lng });
  it("numbers the used stops in the order of the route, without gaps", () => {
    const stops = [stop("a"), stop("b", false), stop("c"), stop("d", true, NaN, NaN)];
    const n = routeNumbers(stops, ["c", "gone", "b", "d", "a", "c"]);
    expect([...n]).toEqual([
      ["c", 1],
      ["a", 2],
    ]);
  });
});
