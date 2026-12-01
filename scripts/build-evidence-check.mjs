// Builds the standalone evidence check for the processor's routine (ADR 0011): src/videoEvidence.ts bundled into one
// file that runs with plain node, no install. Usage: node scripts/build-evidence-check.mjs [output]
// (default dist/evidence-check.mjs, an ignored folder; the output is never committed).
// The built file: `node evidence-check.mjs [--lang de|en] [file.json]` reads the AI's evidence JSON from the file or
// from stdin and prints {steps, counts, durationChecked} as JSON (schema: docs/import-contract.md).
import esbuild from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(resolve(root, "manifest.json"), "utf8"));
const out = resolve(process.argv[2] ?? resolve(root, "dist/evidence-check.mjs"));

const CLI = `
import { evidenceCheck } from "./src/videoEvidence.ts";
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
const i = args.indexOf("--lang");
const lang = i >= 0 && args[i + 1] === "en" ? "en" : "de";
const file = args.filter((a, n) => i < 0 || (n !== i && n !== i + 1))[0];
let input;
try {
  input = JSON.parse(readFileSync(file ?? 0, "utf8"));
} catch (e) {
  process.stderr.write("evidence-check: cannot read the input as JSON: " + (e instanceof Error ? e.message : String(e)) + "\\n");
  process.exit(2);
}
process.stdout.write(JSON.stringify(evidenceCheck(input, lang), null, 2) + "\\n");
`;

const header = [
  `// evidence-check for Better Cooking ${version}`,
  "// Generated, do not edit. Source: better-cooking src/videoEvidence.ts (scripts/build-evidence-check.mjs).",
  "// Usage: node evidence-check.mjs [--lang de|en] [file.json]   (JSON from the file or from stdin)",
].join("\n");

const result = await esbuild.build({
  stdin: { contents: CLI, resolveDir: root, sourcefile: "evidence-check-cli.ts", loader: "ts" },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  target: "node18",
  legalComments: "none",
  logLevel: "warning",
  banner: { js: header },
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, result.outputFiles[0].text);
console.log(`evidence-check ${version} written to ${out}`);
