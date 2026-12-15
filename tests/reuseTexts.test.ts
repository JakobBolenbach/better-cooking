import { describe, expect, it } from "vitest";
import { reuseTexts } from "../src/reuseTexts";

describe("reuseTexts", () => {
  const prev = { aldi: "a", lidl: "b" };
  it("gives back the old object for equal texts", () => {
    expect(reuseTexts(prev, { lidl: "b", aldi: "a" })).toBe(prev);
    expect(reuseTexts({}, {})).toEqual({});
  });
  it("takes the new object when a text, a chain or the number of notes differs", () => {
    const changed = { aldi: "a", lidl: "c" };
    expect(reuseTexts(prev, changed)).toBe(changed);
    const more = { ...prev, penny: "x" };
    expect(reuseTexts(prev, more)).toBe(more);
    const swapped = { aldi: "a", penny: "b" };
    expect(reuseTexts(prev, swapped)).toBe(swapped);
  });
});
