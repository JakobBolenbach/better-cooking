// The directory scan runs an older eslint-plugin-obsidianmd than the repo: its prefer-create-el has no exception for
// helper implementations, so it flagged createElement and createEl("div") inside dev/domPolyfill.ts (1.0.2, #190).
// Every version up to 0.6.0 only flags createElementNS with the SVG namespace.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../dev/domPolyfill.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");

describe("dev/domPolyfill.ts and the directory scan", () => {
  it("does not call createElement", () => {
    expect(source).not.toMatch(/\.createElement\s*\(/);
  });
  it("does not call createEl with div or span", () => {
    expect(source).not.toMatch(/createEl\s*\(\s*["'](div|span)["']/);
  });
});
