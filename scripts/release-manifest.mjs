// Which manifest belongs to which release tag, and the checks around it (docs/developer-guide.md, Releases).
// A tag without a hyphen is a regular release (x.y.z) and must equal the version in manifest.json, which is the
// public version Obsidian reads from main. A tag with a hyphen (x.y.z-beta.n) is a beta for testers (BRAT) and must
// equal the version in manifest-beta.json; manifest.json, package.json and versions.json stay untouched.
import { appendFileSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*))?$/;

/** Parses "x.y.z" or "x.y.z-pre"; throws for anything else (no "v" prefix, no build metadata). */
export function parseVersion(version) {
  const m = VERSION.exec(String(version));
  if (!m) throw new Error(`"${version}" is not a version like 1.2.3 or 1.2.3-beta.1`);
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? null };
}

/** A tag (or version) with a hyphen is a beta. */
export function isBeta(version) {
  return parseVersion(version).pre !== null;
}

/** Compares only x.y.z: negative if a < b, 0 if equal, positive if a > b. */
export function compareCore(a, b) {
  const x = parseVersion(a).core;
  const y = parseVersion(b).core;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The manifest file a tag is compared with. */
export function manifestFileFor(tag) {
  return isBeta(tag) ? "manifest-beta.json" : "manifest.json";
}

/** Throws unless the tag equals the version of the manifest that belongs to it. */
export function checkTag(tag, manifest) {
  const file = manifestFileFor(tag);
  if (manifest.version !== tag) throw new Error(`tag ${tag} != ${file} version ${manifest.version}`);
}

/** manifest-beta.json for a beta version: everything from manifest.json, only the version differs. */
export function buildBetaManifest(manifest, version) {
  if (!isBeta(version)) throw new Error(`${version} is no beta version (needs a hyphen, e.g. 1.1.0-beta.1)`);
  if (compareCore(version, manifest.version) <= 0)
    throw new Error(`beta ${version} must belong to a version after the public ${manifest.version}`);
  return { ...manifest, version };
}

/** Repository check: manifest-beta.json matches manifest.json except for the version, which is the same (no beta
 * running) or a beta of a later version. Returns the list of problems (empty if fine). */
export function checkBetaManifest(manifest, beta) {
  const problems = [];
  for (const key of Object.keys({ ...manifest, ...beta })) {
    if (key !== "version" && JSON.stringify(manifest[key]) !== JSON.stringify(beta[key]))
      problems.push(`manifest-beta.json: "${key}" differs from manifest.json`);
  }
  if (beta.version !== manifest.version) {
    try {
      buildBetaManifest(manifest, beta.version);
    } catch (e) {
      problems.push(`manifest-beta.json: ${e.message}`);
    }
  }
  return problems;
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

function main(args) {
  const [command, tag] = args;
  if (command === "prepare") {
    // In the release workflow: check the tag; for a beta, put manifest-beta.json in the place of manifest.json
    // (only in the CI workspace) so that the release carries the beta manifest. Output: prerelease=true|false.
    const file = manifestFileFor(tag);
    checkTag(tag, readJson(file));
    if (isBeta(tag)) copyFileSync("manifest-beta.json", "manifest.json");
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `prerelease=${isBeta(tag)}\n`);
    console.log(`${tag} matches ${file}`);
  } else if (command === "check") {
    const problems = checkBetaManifest(readJson("manifest.json"), readJson("manifest-beta.json"));
    if (problems.length) throw new Error(problems.join("\n"));
    console.log("manifest-beta.json is fine");
  } else if (command === "beta") {
    // pnpm version:beta 1.1.0-beta.1 (without a version: back to the public version, no beta running)
    const manifest = readJson("manifest.json");
    const beta = tag ? buildBetaManifest(manifest, tag) : manifest;
    return JSON.stringify(beta, null, 2) + "\n";
  } else {
    throw new Error("usage: release-manifest.mjs prepare <tag> | check | beta [version]");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const out = main(process.argv.slice(2));
    if (out) {
      writeFileSync("manifest-beta.json", out);
      console.log(`manifest-beta.json: ${JSON.parse(out).version}`);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
