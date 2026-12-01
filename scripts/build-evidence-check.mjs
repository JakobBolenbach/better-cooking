// Builds the standalone evidence check for the processor's routine (ADR 0011): src/videoEvidence.ts bundled into one
// file that runs with plain node, no install. Usage: node scripts/build-evidence-check.mjs [output]
// (default dist/evidence-check.mjs, an ignored folder; the output is never committed).
// The built file: `node evidence-check.mjs (--duration <sec> | --no-duration) [--lang de|en] [file.json]` reads the AI's
// evidence JSON from the file or from stdin and prints {version, source, steps, counts, durationSec} as JSON (schema:
// docs/import-contract.md). The video's length comes only from --duration (a field in the JSON is ignored); without
// it the check refuses to run unless --no-duration says that no timestamp can be proven (every step is an assumption).
// Exit codes: 2 bad arguments or input, 3 no step in the result.
import esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(resolve(root, "manifest.json"), "utf8"));
const out = resolve(process.argv[2] ?? resolve(root, "dist/evidence-check.mjs"));

const CLI = `
import { evidenceCheck } from "./src/videoEvidence.ts";
import { readFileSync } from "node:fs";
const fail = (code, msg) => {
  process.stderr.write("evidence-check: " + msg + "\\n");
  process.exit(code);
};
let lang = "de";
let duration;
let noDuration = false;
let file;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--lang") {
    lang = args[++i];
    if (lang !== "de" && lang !== "en") fail(2, "--lang must be de or en");
  } else if (a === "--duration") {
    const v = args[++i];
    duration = /^\\d+(\\.\\d+)?$/.test(v ?? "") ? Math.floor(Number(v)) : NaN;
    if (!(duration > 0)) fail(2, "--duration needs the video length in seconds (decimals are floored), at least 1");
  } else if (a === "--no-duration") noDuration = true;
  else if (a.startsWith("-")) fail(2, "unknown argument " + a);
  else if (file === undefined) file = a;
  else fail(2, "more than one input file");
}
if (duration !== undefined && noDuration) fail(2, "--duration and --no-duration exclude each other");
if (duration === undefined && !noDuration)
  fail(2, "give --duration <sec>, or --no-duration if the length is unknown (then every step is an assumption)");
let input;
try {
  input = JSON.parse(readFileSync(file ?? 0, "utf8"));
} catch (e) {
  fail(2, "cannot read the input as JSON: " + (e instanceof Error ? e.message : String(e)));
}
const result = evidenceCheck(input, { lang, durationSec: duration });
if (result.counts.total === 0) fail(3, "the input holds no usable step (" + result.counts.dropped + " dropped)");
process.stdout.write(JSON.stringify({ version: __VERSION__, source: __SOURCE__, ...result }, null, 2) + "\\n");
`;

const build = (define, banner) =>
  esbuild.build({
    stdin: { contents: CLI, resolveDir: root, sourcefile: "evidence-check-cli.ts", loader: "ts" },
    bundle: true,
    write: false,
    metafile: true,
    platform: "node",
    format: "esm",
    target: "node18",
    legalComments: "none",
    logLevel: "warning",
    define,
    banner: banner ? { js: banner } : undefined,
  });

/**
 * `git describe --always --dirty` of the checkout (a short SHA, or a tag description); with uncommitted changes, and
 * without git (a zip, no git on the PATH, or EVIDENCE_CHECK_NO_GIT set, for the test) a hash of the source files that went into the bundle is added or used.
 */
function sourceId(inputs) {
  const h = createHash("sha256")
    .update(CLI)
    .update(readFileSync(fileURLToPath(import.meta.url)));
  for (const f of Object.keys(inputs).sort()) {
    const path = resolve(root, f);
    if (existsSync(path) && statSync(path).isFile()) h.update(f).update(readFileSync(path));
  }
  const hash = `src-${h.digest("hex").slice(0, 10)}`;
  if (process.env.EVIDENCE_CHECK_NO_GIT) return hash;
  try {
    const d = execFileSync("git", ["describe", "--always", "--dirty"], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
    if (!d) return hash;
    return d.endsWith("-dirty") ? `${d}-${hash}` : d;
  } catch {
    return hash;
  }
}

const probe = await build({ __VERSION__: '""', __SOURCE__: '""' });
const source = sourceId(probe.metafile.inputs);
const header = [
  `// evidence-check for Better Cooking ${version} (${source})`,
  "// Generated, do not edit. Source: better-cooking src/videoEvidence.ts (scripts/build-evidence-check.mjs).",
  "// Usage: node evidence-check.mjs (--duration <sec> | --no-duration) [--lang de|en] [file.json]",
].join("\n");
const result = await build({ __VERSION__: JSON.stringify(version), __SOURCE__: JSON.stringify(source) }, header);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, result.outputFiles[0].text);
console.log(`evidence-check ${version} (${source}) written to ${out}`);
