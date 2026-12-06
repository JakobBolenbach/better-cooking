import { describe, expect, it } from "vitest";
import { lightAt } from "../src/lightWord";

describe("lightAt", () => {
  it("takes light and leicht with its endings as a marker", () => {
    expect(lightAt(["light", "feta"])).toEqual([true, false]);
    expect(lightAt(["leichter", "frischkase"])).toEqual([true, false]);
    expect(lightAt(["frischkase", "leicht"])).toEqual([false, true]);
  });
  it("does not take leicht where it names another quality", () => {
    expect(lightAt(["butter", "leicht", "gesalzen"])).toEqual([false, false, false]);
    expect(lightAt(["leicht", "geraucherter", "lachs"])).toEqual([false, false, false]);
    expect(lightAt(["kakao", "leicht", "loslich"])).toEqual([false, false, false]);
  });
  it("does not take leicht in a drink", () => {
    expect(lightAt(["mineralwasser", "leicht"])).toEqual([false, false]);
    expect(lightAt(["leicht", "wasser"])).toEqual([false, false]);
  });
});
