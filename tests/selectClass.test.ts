import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Obsidian turns off the native arrow of every select and draws its own only on the class "dropdown" (#509). A select
// without it has no arrow in the real Obsidian, which the browser preview does not show.
const sourceFiles = (d: URL): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(new URL(`${e.name}/`, d))
      : e.name.endsWith(".tsx")
        ? [fileURLToPath(new URL(e.name, d))]
        : [],
  );

describe("select boxes", () => {
  it("every <select> in src/ui carries the class dropdown", () => {
    const bad: string[] = [];
    let seen = 0;
    for (const f of sourceFiles(new URL("../src/ui/", import.meta.url))) {
      for (const m of readFileSync(f, "utf8").matchAll(/<select\b[^>]*>/g)) {
        seen++;
        if (!/\bclass="[^"]*\bdropdown\b/.test(m[0])) bad.push(f);
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
});
