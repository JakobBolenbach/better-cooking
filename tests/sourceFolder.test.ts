// ADR 0015 point 2: every reader sees only the resolved recipe folder. Code outside the resolver and the setting's own row must not read `settings.folder`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "..", "src");
/** The resolver reads the stored value from `s.folder` (src/layoutState.ts); the row that edits it is the only other place. */
const ALLOWED = new Set(["settingsRows.ts"]);
const READS = /\bsettings(?:\(\))?\.folder\b|\bsettings\)\.folder\b/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe("the recipe folder has one reader", () => {
  it("nothing outside the resolver reads settings.folder", () => {
    const offenders = files(SRC)
      .filter((f) => !ALLOWED.has(path.basename(f)))
      .filter((f) => READS.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("the check sees the ways the code reads it", () => {
    for (const code of [
      "p.settings.folder",
      "this.plugin.settings.folder",
      "host.settings().folder",
      "(await load()).settings.folder",
    ])
      expect(READS.test(code), code).toBe(true);
    expect(READS.test("p.resolvedFolder()")).toBe(false);
  });
});
