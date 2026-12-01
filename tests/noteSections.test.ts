import { describe, expect, it } from "vitest";
import { fenced, linesOf, sectionEnd, sectionId, sectionsOf } from "../src/noteSections";

describe("noteSections", () => {
  it("reads lines without the CR of CRLF", () => {
    expect(linesOf("a\r\nb\n")).toEqual(["a", "b", ""]);
  });
  it("finds level-2 sections outside code, with their last line", () => {
    const lines = linesOf("# T\n## A\nx\n### sub\n## B\n");
    const spans = sectionsOf(lines, fenced(lines));
    expect(spans.map((s) => [s.name, s.start, s.end])).toEqual([
      ["A", 1, 3],
      ["B", 4, 5],
    ]);
  });
  it("a fence closes only with the same character and at least as many", () => {
    const lines = linesOf("````\n```\n## inside\n~~~\n````\n## out\n~~~\n## in\n~~~~\n");
    const skip = fenced(lines);
    expect(sectionsOf(lines, skip).map((s) => s.name)).toEqual(["out"]);
    expect(skip.slice(0, 5)).toEqual([true, true, true, true, true]);
  });
  it("a heading inside code does not end a section", () => {
    const lines = linesOf("## A\n```\n## x\n```\ntext\n## B\n");
    expect(sectionEnd(lines, 0)).toBe(4);
  });
  it("gives equal ids to names that differ in case, accents and punctuation", () => {
    expect(sectionId("Müller-Markt!")).toBe(sectionId("müller markt"));
    expect(sectionId("!!!")).toBe("!!!");
  });
});
