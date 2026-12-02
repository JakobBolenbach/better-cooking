// The coordinates a chain's list gives (#325): numbers or numeric strings inside Germany, rounded to 5 decimals; nothing else.
import { describe, expect, it } from "vitest";
import { marketCoords } from "../../src/chains/marketCoords";

describe("marketCoords", () => {
  it("takes numbers and numeric strings and rounds to 5 decimals", () => {
    expect(marketCoords(50.9413035, 6.958138)).toEqual({ lat: 50.9413, lon: 6.95814 });
    expect(marketCoords("53.03672", "8.64581")).toEqual({ lat: 53.03672, lon: 8.64581 });
    expect(marketCoords("51.6657473", "7.8286128")).toEqual({ lat: 51.66575, lon: 7.82861 });
    expect(marketCoords("50,94", "6,96")).toEqual({ lat: 50.94, lon: 6.96 });
  });
  it("gives nothing for a point outside Germany, huge numbers, non-finite numbers and swapped values", () => {
    for (const bad of [
      [0, 0],
      [48.85, 2.35],
      [1e308, 1e308],
      [-1e308, 6],
      [Infinity, 7],
      [NaN, NaN],
      [6.96, 50.94],
      ["1e2", "7"],
      ["50.94abc", "6.96"],
      ["", ""],
      [null, undefined],
      [{ valueOf: () => 50.9 }, 6.9],
      [[50.9], [6.9]],
    ] as const)
      expect(marketCoords(bad[0], bad[1])).toBeUndefined();
  });
  it("keeps the edge of the box and drops a point that rounding would not change but lies outside", () => {
    expect(marketCoords(47.2, 5.8)).toEqual({ lat: 47.2, lon: 5.8 });
    expect(marketCoords(47.19999, 5.8)).toBeUndefined();
    expect(marketCoords(55.1, 15.1)).toEqual({ lat: 55.1, lon: 15.1 });
    expect(marketCoords(55.10001, 15.1)).toBeUndefined();
  });
});
