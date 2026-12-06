// ADR 0015 point 2: every reader sees only the resolved recipe folder. Code outside the resolver and the setting's own row must not read `settings.folder`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "..", "src");
/** The resolver reads the stored value (layoutState.ts), the move command writes it (moveNotesService.ts), the row edits it (settingsRows.ts). */
const ALLOWED = new Set(["settingsRows.ts", "layoutState.ts", "moveNotesService.ts"]);
const READS =
  /\b(?:settings(?:\(\))?|s)\.folder\b|\bsettings\)\.folder\b|\{[^}]*\bfolder\b[^}]*\}\s*=\s*[\w.()]*settings\b/;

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
      "const { folder } = this.plugin.settings;",
      "const { folderAuto, folder } = p.settings;",
      "if (s.folder !== m.to)",
    ])
      expect(READS.test(code), code).toBe(true);
    expect(READS.test("p.resolvedFolder()")).toBe(false);
    expect(READS.test("const { folderAuto } = p.settings;")).toBe(false);
    expect(READS.test("this.plugin.settings.folderAuto")).toBe(false);
  });
});
