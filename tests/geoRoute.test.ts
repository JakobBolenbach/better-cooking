import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_ROUTE_STOPS,
  MAX_URL_LENGTH,
  directionsUrl,
  driveMinutes,
  placeText,
  radiusLabel,
  roadKm,
  routeOrder,
} from "../src/geoRoute";
import { haversineKm } from "../src/geo";
import { setLanguage } from "../src/i18n";

const DEG_KM = 111.19508;
const home = { lat: 0, lng: 0 };
const east = (tenths: number) => ({ lat: 0, lng: tenths / 10 });

describe("routeOrder", () => {
  it("orders stops along a line, one way and round trip (0.1 degree = 11.1195 km)", () => {
    const stops = [east(3), east(1), east(2)];
    const one = routeOrder(home, stops, false);
    expect(one.order).toEqual([east(1), east(2), east(3)]);
    expect(one.km).toBeCloseTo(0.3 * DEG_KM, 3);
    expect(one.legs).toHaveLength(3);
    const round = routeOrder(home, stops, true);
    // out and back along a line is as long in both directions; the tie goes to the first tour in input order (3 is listed first)
    expect(round.order).toEqual([east(3), east(2), east(1)]);
    expect(round.km).toBeCloseTo(0.6 * DEG_KM, 3);
    expect(round.legs).toHaveLength(4);
  });
  it("one way ends at the stop that makes the tour shortest, not at the nearest first", () => {
    // stops at +0.1 and -0.3: going to +0.1 first costs 0.1 + 0.4 = 0.5; to -0.3 first costs 0.3 + 0.4 = 0.7
    const r = routeOrder(home, [east(-3), east(1)], false);
    expect(r.order).toEqual([east(1), east(-3)]);
    expect(r.km).toBeCloseTo(0.5 * DEG_KM, 3);
  });
  it("breaks a tie by the input order, whichever way the input is given", () => {
    const a = { lat: 0, lng: 0.1, id: "a" };
    const b = { lat: 0, lng: -0.1, id: "b" };
    expect(routeOrder(home, [a, b], true).order.map((s) => s.id)).toEqual(["a", "b"]);
    expect(routeOrder(home, [b, a], true).order.map((s) => s.id)).toEqual(["b", "a"]);
    expect(routeOrder(home, [a, b], false).order.map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("handles no stop and one stop", () => {
    expect(routeOrder(home, [], true)).toEqual({ order: [], km: 0, legs: [0] });
    const one = routeOrder(home, [east(1)], true);
    expect(one.km).toBeCloseTo(0.2 * DEG_KM, 3);
  });
  it("tries every permutation of four stops and keeps extra fields", () => {
    const stops = [
      { lat: 0, lng: 0.4, id: "d" },
      { lat: 0, lng: 0.1, id: "a" },
      { lat: 0, lng: 0.3, id: "c" },
      { lat: 0, lng: 0.2, id: "b" },
    ];
    expect(routeOrder(home, stops, false).order.map((s) => s.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("tries every permutation of five stops: the tour is shorter than the nearest-first one (ADR 0012 D7)", () => {
    // A set where nearest-first (c, a, d, b, e: 19.6 units) is not the shortest tour (a, c, d, b, e: 18.2 units).
    const at = (x: number, y: number, id: string) => ({ lat: y / 10, lng: x / 10, id });
    const stops = [at(-2, 4, "a"), at(3, -3, "b"), at(0, 4, "c"), at(2, 5, "d"), at(4, -4, "e")];
    const r = routeOrder({ lat: 0, lng: 0 }, stops, false);
    expect(r.order.map((x) => x.id)).toEqual(["a", "c", "d", "b", "e"]);
    const greedy = ["c", "a", "d", "b", "e"].map((id) => stops.find((x) => x.id === id)!);
    const greedyKm = [{ lat: 0, lng: 0 }, ...greedy].reduce(
      (km, p, i, all) => (i ? km + haversineKm(all[i - 1], p) : 0),
      0,
    );
    expect(r.km).toBeLessThan(greedyKm - 1);
    expect(MAX_ROUTE_STOPS).toBe(5);
  });
  it("uses nearest-first above five stops and the same result on each run", () => {
    const stops = [6, 1, 5, 2, 4, 3].map(east);
    const r = routeOrder(home, stops, false);
    expect(r.order).toEqual([1, 2, 3, 4, 5, 6].map(east));
    expect(routeOrder(home, stops, false)).toEqual(r);
  });
  it("leaves out stops that are no coordinates", () => {
    const r = routeOrder(home, [{ lat: NaN, lng: 0 }, east(1)], false);
    expect(r.order).toEqual([east(1)]);
  });
});

describe("travel estimate", () => {
  it("multiplies straight km by 1.3 for the road", () => {
    expect(roadKm(10)).toBeCloseTo(13, 9);
  });
  it("gives minutes as a range at 60 and 40 km/h (the table of the research: 5 km 7-10, 15 km 20-29, 30 km 39-59)", () => {
    expect(driveMinutes(5)).toEqual({ min: 7, max: 10 });
    expect(driveMinutes(10)).toEqual({ min: 13, max: 20 });
    expect(driveMinutes(15)).toEqual({ min: 20, max: 29 });
    expect(driveMinutes(20)).toEqual({ min: 26, max: 39 });
    expect(driveMinutes(30)).toEqual({ min: 39, max: 59 });
  });
});

describe("radiusLabel", () => {
  beforeEach(() => setLanguage("de"));
  it("says ca. N-M Min. mit dem Auto", () => {
    expect(radiusLabel(15)).toBe("ca. 20–29 Min. mit dem Auto");
  });
  it("is English with the English interface", () => {
    setLanguage("en");
    expect(radiusLabel(15)).toBe("about 20–29 min by car");
  });
});

describe("placeText", () => {
  it("prefers the address over the coordinates", () => {
    expect(placeText({ address: "Beispielstraße 1, 50667 Köln", lat: 50.9, lng: 6.9 })).toBe(
      "Beispielstraße 1, 50667 Köln",
    );
  });
  it("falls back to lat,lng with five decimals", () => {
    expect(placeText({ address: "  ", lat: 50.93751, lng: 6.96034 })).toBe("50.93751,6.96034");
    expect(placeText({ lat: 50.9, lng: 6.9 })).toBe("50.90000,6.90000");
  });
  it("is null without address and without usable coordinates", () => {
    expect(placeText({})).toBeNull();
    expect(placeText({ lat: 200, lng: 0 })).toBeNull();
    expect(placeText({ address: null })).toBeNull();
  });
  it("neutralises hostile text: no pipe, no control characters, cut to 150 characters", () => {
    expect(placeText({ address: "A|B\nC\u0000D" })).toBe("A B C D");
    expect(placeText({ address: "x".repeat(400) })).toHaveLength(150);
  });
  it("never leaves half an emoji: cut by code point, lone surrogates go, encodeURIComponent does not throw", () => {
    const cut = placeText({ address: "x".repeat(149) + "😀😀" });
    expect(cut).toBe("x".repeat(149) + "😀");
    expect(Array.from(cut!)).toHaveLength(150);
    expect(placeText({ address: "Weg \uD83D 1" })).toBe("Weg 1");
    expect(placeText({ address: "Weg \uDE00 1" })).toBe("Weg 1");
    const link = directionsUrl({
      stops: [{ address: "x".repeat(149) + "😀😀" }, { address: "a\uD83D" }],
      mobile: false,
    });
    expect(link?.url).toContain("%F0%9F%98%80");
    expect(link?.url).not.toContain("%ED"); // no encoded surrogate
  });
});

describe("directionsUrl", () => {
  const s = (n: number) => ({ address: `Teststraße ${n}, 50667 Köln` });
  it("builds the link with the last stop as destination and the others as waypoints", () => {
    const r = directionsUrl({ stops: [s(1), s(2), s(3)], mobile: false });
    expect(r?.url).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=Teststra%C3%9Fe%203%2C%2050667%20K%C3%B6ln&waypoints=Teststra%C3%9Fe%201%2C%2050667%20K%C3%B6ln%7CTeststra%C3%9Fe%202%2C%2050667%20K%C3%B6ln&travelmode=driving",
    );
    expect(r).toMatchObject({ used: 3, dropped: 0 });
  });
  it("puts the origin in on desktop when given; the last stop stays the destination", () => {
    const r = directionsUrl({ stops: [s(1), s(2)], origin: { lat: 50.9375, lng: 6.9603 }, mobile: false });
    expect(r?.url).toBe(
      "https://www.google.com/maps/dir/?api=1&origin=50.93750%2C6.96030&destination=Teststra%C3%9Fe%202%2C%2050667%20K%C3%B6ln&waypoints=Teststra%C3%9Fe%201%2C%2050667%20K%C3%B6ln&travelmode=driving",
    );
    expect(r?.used).toBe(2);
  });
  it("sends no home point on a phone: neither as origin nor anywhere else", () => {
    const r = directionsUrl({ stops: [s(1), s(2)], origin: { lat: 50.9375, lng: 6.9603 }, mobile: true });
    expect(r?.url).not.toContain("origin");
    expect(r?.url).not.toContain("50.9375");
    expect(r?.used).toBe(2);
  });
  it("leaves the origin out on a phone even when it is given", () => {
    const r = directionsUrl({ stops: [s(1)], origin: { lat: 50.9375, lng: 6.9603 }, mobile: true });
    expect(r?.url).not.toContain("origin");
  });
  it("has no waypoints parameter for one stop", () => {
    expect(directionsUrl({ stops: [s(1)], mobile: true })?.url).not.toContain("waypoints");
  });
  it("carries the first stops in route order: 4 on a phone, 10 elsewhere, the last of them is the destination", () => {
    const stops = Array.from({ length: 12 }, (_, i) => s(i + 1));
    const numbers = (url: string) => {
      const q = new URL(url).searchParams;
      return [...(q.get("waypoints")?.split("|") ?? []), q.get("destination")!].map((t) =>
        Number(/Teststraße (\d+)/.exec(t)![1]),
      );
    };
    const phone = directionsUrl({ stops, mobile: true });
    expect(numbers(phone!.url)).toEqual([1, 2, 3, 4]);
    expect(phone).toMatchObject({ used: 4, dropped: 8 });
    const desktop = directionsUrl({ stops, mobile: false });
    expect(numbers(desktop!.url)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(desktop).toMatchObject({ used: 10, dropped: 2 });
    const five = directionsUrl({ stops: stops.slice(0, 5), mobile: true });
    expect(numbers(five!.url)).toEqual([1, 2, 3, 4]); // "link has the first 4 of 5 stops"
    expect(five).toMatchObject({ used: 4, dropped: 1 });
  });
  it("counts stops without a place as dropped", () => {
    const r = directionsUrl({ stops: [s(1), {}, s(2)], mobile: false });
    expect(r).toMatchObject({ used: 2, dropped: 1 });
    expect(directionsUrl({ stops: [{}], mobile: false })).toBeNull();
  });
  it("keeps the address within 2048 characters by dropping stops from the end", () => {
    const long = (n: number) => ({ address: `${"ö".repeat(140)} ${n}` });
    const r = directionsUrl({ stops: Array.from({ length: 10 }, (_, i) => long(i)), mobile: false });
    expect(r).not.toBeNull();
    expect(r!.url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    expect(r!.dropped).toBeGreaterThan(0);
  });
  it("leaves out a hostile long origin instead of the whole link, and a long stop alone still gives a link", () => {
    const emoji = { address: "\u{1F600}".repeat(200) };
    const r = directionsUrl({ stops: [emoji, s(2)], origin: emoji, mobile: false });
    expect(r).not.toBeNull();
    expect(r!.url).not.toContain("origin=");
    expect(r!.url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    expect(r!.used).toBeGreaterThan(0);
    const alone = directionsUrl({ stops: [emoji], mobile: false });
    expect(alone).toMatchObject({ used: 1, dropped: 0 });
  });
  it("encodes hostile text: no raw & # | < > quotes in the parameter values", () => {
    const r = directionsUrl({
      stops: [{ address: 'Evil&destination=x#frag|y <script>alert("1")</script>\'' }],
      mobile: false,
    });
    const query = r!.url.split("?")[1];
    expect(query.split("&")).toEqual([
      "api=1",
      expect.stringMatching(/^destination=[A-Za-z0-9%_.!~*'()-]+$/),
      "travelmode=driving",
    ]);
    expect(r!.url).not.toMatch(/[<>"#|\s]/);
    expect(r!.url.startsWith("https://www.google.com/maps/dir/?api=1&")).toBe(true);
  });
});
