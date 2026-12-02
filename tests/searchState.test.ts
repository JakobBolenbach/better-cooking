// The stored answer of a radius search is covered with the planner in tests/shopPlanSearch.test.ts and with the service in tests/radiusService.test.ts.
import { describe, expect, it } from "vitest";
import { searchKey } from "../src/searchState";

describe("searchKey", () => {
  it("is the place at 2 decimals and the radius", () => {
    expect(searchKey({ lat: 50.9, lng: 6.96 }, 15)).toBe("50.90,6.96,15");
  });
});
