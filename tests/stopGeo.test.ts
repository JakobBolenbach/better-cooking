// Coordinates of the Stores note (#322): the Germany box, the text form and the distance.
import { describe, expect, it } from "vitest";
import { distanceKm, formatCoordinates, inGermany, parseCoordinates, roundTo } from "../src/stopGeo";

describe("Germany box", () => {
  it("takes points inside and the edges", () => {
    expect(inGermany(52.52, 13.405)).toBe(true);
    expect(inGermany(47.2, 5.8)).toBe(true);
    expect(inGermany(55.1, 15.1)).toBe(true);
  });
  it("rejects points abroad, non-finite numbers and non-numbers", () => {
    expect(inGermany(48.85, 2.35)).toBe(false);
    expect(inGermany(52.52, 15.2)).toBe(false);
    expect(inGermany(NaN, 10)).toBe(false);
    expect(inGermany(50, Infinity)).toBe(false);
    expect(inGermany("52", "13")).toBe(false);
    expect(inGermany(undefined, undefined)).toBe(false);
  });
});

describe("coordinate text", () => {
  it("reads point and comma decimals", () => {
    expect(parseCoordinates("52.52, 13.405")).toEqual({ lat: 52.52, lng: 13.405 });
    expect(parseCoordinates("52,52; 13,405")).toEqual({ lat: 52.52, lng: 13.405 });
    expect(parseCoordinates("52.52 13.405")).toEqual({ lat: 52.52, lng: 13.405 });
    expect(parseCoordinates("52.5,13.4")).toEqual({ lat: 52.5, lng: 13.4 });
  });
  it("rejects anything else", () => {
    for (const bad of ["", "NaN, 13", "52.5", "1e3, 13", "52.5, 13.4, 5", "abc", "Infinity, 1", "../../x, 1"])
      expect(parseCoordinates(bad)).toBeUndefined();
  });
  it("writes five decimals with a point", () => {
    expect(formatCoordinates({ lat: 52.5, lng: 13.405123456 })).toBe("52.50000, 13.40512");
    expect(roundTo(52.526, 2)).toBe(52.53);
  });
});

describe("distance", () => {
  it("is the straight line", () => {
    expect(distanceKm({ lat: 52.52, lng: 13.405 }, { lat: 52.52, lng: 13.405 })).toBe(0);
    const d = distanceKm({ lat: 52.52, lng: 13.405 }, { lat: 53.55, lng: 10.0 });
    expect(d).toBeGreaterThan(250);
    expect(d).toBeLessThan(260);
  });
});
