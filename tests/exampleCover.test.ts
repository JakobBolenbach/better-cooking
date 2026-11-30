// The picture of the example recipe (#228): static, small, and the bytes of the file are the markup.
import { describe, expect, it } from "vitest";
import { EXAMPLE_COVER_SVG, exampleCover } from "../src/exampleCover";

describe("the example recipe's cover", () => {
  it("is an SVG of the card's shape", () => {
    expect(EXAMPLE_COVER_SVG.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"')).toBe(true);
    expect(EXAMPLE_COVER_SVG.trimEnd().endsWith("</svg>")).toBe(true);
  });
  it("is static: no script, no event handler, no link, no outside resource", () => {
    expect(EXAMPLE_COVER_SVG).not.toMatch(
      /<script|<image|<foreignObject|<use|\son\w+=|href|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i,
    );
  });
  it("stays small (it ships inside the plugin)", () => {
    expect(new TextEncoder().encode(EXAMPLE_COVER_SVG).byteLength).toBeLessThan(4000);
  });
  it("as a file: the svg extension and exactly the bytes of the markup", () => {
    const f = exampleCover();
    expect(f.extension).toBe("svg");
    expect(new TextDecoder().decode(f.data)).toBe(EXAMPLE_COVER_SVG);
  });
});
