// The flyer's bytes live in memory only (ADR 0012 "fetched prices", SECURITY.md): the code that downloads, reads and parses the flyer has no way to write
// anything. This test reads the code (comments left out) and fails when one of those files names a write path, so a later change cannot add one unseen.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strip = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const FORBIDDEN =
  /\b(vault|adapter|writeBinary|createBinary|modifyBinary|appendBinary|localStorage|sessionStorage|indexedDB|createObjectURL|FileReader|writeFile|writeFileSync|createWriteStream|caches|saveFile|Blob)\b|from "node:|require\(/;

const chainFiles = readdirSync("src/chains")
  .filter((f) => /^lidl.*\.ts$/.test(f))
  .map((f) => `src/chains/${f}`);

describe("the flyer's bytes are never written", () => {
  it.each([...chainFiles, "src/pdfText.ts", "src/priceFetch.ts"])("%s has no write path", (file) => {
    expect(strip(readFileSync(file, "utf8"))).not.toMatch(FORBIDDEN);
  });
  it("covers the Lidl modules", () => {
    expect(chainFiles.length).toBeGreaterThanOrEqual(6);
  });
});
