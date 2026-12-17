import { describe, expect, it } from "vitest";
import { ordinal } from "../src/ordinal";

describe("ordinal", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
    [22, "22nd"],
    [23, "23rd"],
    [101, "101st"],
    [111, "111th"],
  ])("English %i is %s", (n, text) => expect(ordinal(n, "en")).toBe(text));

  it("German is the number with a dot", () => {
    expect([1, 3, 11, 101].map((n) => ordinal(n, "de"))).toEqual(["1.", "3.", "11.", "101."]);
  });
});
