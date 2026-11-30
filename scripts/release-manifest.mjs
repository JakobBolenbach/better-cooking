// Which manifest belongs to which release tag, and the checks around it (docs/developer-guide.md, Releases).
// A tag without a hyphen is a regular release (x.y.z) and must equal the version in manifest.json, which is the
// public version Obsidian reads from main. A tag with a hyphen is a beta for testers (x.y.z-beta.n) and must equal
// the version in manifest-beta.json; manifest.json, package.json and versions.json stay untouched by a beta.
// The release of a beta carries manifest-beta.json as its manifest.json asset (BRAT reads that from the release).
import { appendFileSync, copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*))?$/;
const BETA = /^(\d+)\.(\d+)\.(\d+)-beta\.(0|[1-9]\d*)$/;
const DOTTED = /^\d+(\.\d+)*$/;
const NO_BETA_FILE =
  "manifest-beta.json is missing; create it with `pnpm version:beta` (without a version: same as manifest.json)";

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

/** Beta versions are x.y.z-beta.n with n without a leading zero; returns { core, n }. */
export function parseBeta(version) {
  const m = BETA.exec(String(version));
  if (!m) throw new Error(`"${version}" is not a beta version like 1.2.3-beta.1`);
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], n: Number(m[4]) };
}

const compareNumbers = (x, y) => {
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

/** Compares only x.y.z: negative if a < b, 0 if equal, positive if a > b. */
export function compareCore(a, b) {
  return compareNumbers(parseVersion(a).core, parseVersion(b).core);
}

/** Compares two dotted numbers such as minAppVersion ("1.11.4"). */
export function compareDotted(a, b) {
  for (const v of [a, b]) if (!DOTTED.test(String(v))) throw new Error(`"${v}" is not a version number like 1.11.4`);
  return compareNumbers(String(a).split(".").map(Number), String(b).split(".").map(Number));
}

/** Order of two release versions, betas of a version before the version itself: x.y.z-beta.n < x.y.z. */
export function compareVersions(a, b) {
  const c = compareCore(a, b);
  if (c !== 0) return c;
  const x = parseVersion(a).pre;
  const y = parseVersion(b).pre;
  if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
  return parseBeta(a).n - parseBeta(b).n;
}

/** The manifest file a tag is compared with. */
export function manifestFileFor(tag) {
  return isBeta(tag) ? "manifest-beta.json" : "manifest.json";
}

/** Throws unless the tag equals the version of the manifest that belongs to it. */
export function checkTag(tag, manifest) {
  if (isBeta(tag)) parseBeta(tag);
  const file = manifestFileFor(tag);
  if (manifest.version !== tag) throw new Error(`tag ${tag} != ${file} version ${manifest.version}`);
}

/** manifest-beta.json for a new beta: everything from manifest.json, only the version differs; a higher
 * minAppVersion of the running beta stays. `previous` is the current manifest-beta.json; the new beta must be
 * higher than the version in it. */
export function buildBetaManifest(manifest, version, previous = manifest) {
  parseBeta(version);
  if (compareCore(version, manifest.version) <= 0)
    throw new Error(`beta ${version} must belong to a version after the public ${manifest.version}`);
  if (compareVersions(version, previous.version) <= 0)
    throw new Error(`beta ${version} must be higher than the current ${previous.version} in manifest-beta.json`);
  const minAppVersion =
    compareDotted(previous.minAppVersion, manifest.minAppVersion) > 0 ? previous.minAppVersion : manifest.minAppVersion;
  return { ...manifest, version, minAppVersion };
}

function sameValue(a, b) {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => sameValue(a[k], b[k]));
}

/** manifest-beta.json matches manifest.json except for version and a minAppVersion that is not lower; the version
 * is the same (no beta running) or a beta of a later version. Returns the problems (empty if fine). */
export function checkBetaManifest(manifest, beta) {
  const problems = [];
  for (const key of new Set([...Object.keys(manifest), ...Object.keys(beta)])) {
    if (key === "version") continue;
    if (key === "minAppVersion") {
      try {
        if (compareDotted(beta.minAppVersion, manifest.minAppVersion) < 0)
          problems.push("manifest-beta.json: minAppVersion is lower than in manifest.json");
      } catch (e) {
        problems.push(`manifest-beta.json: minAppVersion: ${e.message}`);
      }
    } else if (!sameValue(manifest[key], beta[key])) {
      problems.push(`manifest-beta.json: "${key}" differs from manifest.json`);
    }
  }
  if (beta.version !== manifest.version) {
    try {
      parseBeta(beta.version);
      if (compareCore(beta.version, manifest.version) <= 0)
        problems.push(`manifest-beta.json: ${beta.version} must belong to a version after ${manifest.version}`);
    } catch (e) {
      problems.push(`manifest-beta.json: ${e.message}`);
    }
  } else if (beta.minAppVersion !== manifest.minAppVersion) {
    problems.push("manifest-beta.json: without a running beta minAppVersion equals manifest.json");
  }
  return problems;
}

/** Repository check (CI): the three version files agree, id and description follow Obsidian's rules, and
 * manifest-beta.json fits manifest.json. `beta` is null if the file is missing. */
export function checkRepository({ manifest, pkg, versions, beta }) {
  const problems = [];
  const NO_BETA_HERE =
    "is a beta version; set betas with `pnpm version:beta`, never in manifest.json, package.json or versions.json";
  if (isBeta(manifest.version)) problems.push(`manifest.json ${manifest.version} ${NO_BETA_HERE}`);
  if (isBeta(pkg.version)) problems.push(`package.json ${pkg.version} ${NO_BETA_HERE}`);
  for (const key of Object.keys(versions)) if (key.includes("-")) problems.push(`versions.json ${key} ${NO_BETA_HERE}`);
  if (!DOTTED.test(String(manifest.minAppVersion)))
    problems.push(`manifest.json: minAppVersion "${manifest.minAppVersion}" is not a version number`);
  if (manifest.version !== pkg.version) problems.push(`manifest ${manifest.version} != package ${pkg.version}`);
  if (versions[manifest.version] !== manifest.minAppVersion)
    problems.push("versions.json is missing the current version");
  if (/obsidian/i.test(manifest.id)) problems.push("id must not contain obsidian");
  if (manifest.description.length > 250) problems.push("description longer than 250 characters");
  if (beta === null) problems.push(NO_BETA_FILE);
  else problems.push(...checkBetaManifest(manifest, beta));
  return problems;
}

/** What the release workflow does for a tag: the manifest file that must equal the tag, whether it replaces
 * manifest.json in the release (beta), and whether the release is a pre-release. Throws if the tag does not fit. */
export function planRelease(tag, { manifest, beta }) {
  const file = manifestFileFor(tag);
  if (!isBeta(tag)) {
    checkTag(tag, manifest);
    return { file, copy: false, prerelease: false };
  }
  if (beta === null) throw new Error(NO_BETA_FILE);
  checkTag(tag, beta);
  const problems = checkBetaManifest(manifest, beta);
  if (problems.length) throw new Error(problems.join("\n"));
  return { file, copy: true, prerelease: true };
}

/** A regular release ends a running beta unless the beta belongs to a later version (hotfix next to a beta). The
 * minAppVersion of an ended beta goes into the public manifest and versions.json. Returns the new manifest.json,
 * versions.json and manifest-beta.json for `version`, which must not be a beta (`pnpm version:beta` sets those). */
export function afterRelease(manifest, beta, version, versions = {}) {
  if (isBeta(version))
    throw new Error(`${version} is a beta version; set betas with \`pnpm version:beta\`, not \`pnpm version\``);
  const running = beta !== null && isBeta(beta.version) && compareCore(beta.version, version) > 0;
  const minApp =
    beta !== null && !running && compareDotted(beta.minAppVersion, manifest.minAppVersion) > 0
      ? beta.minAppVersion
      : manifest.minAppVersion;
  const next = { ...manifest, version, minAppVersion: minApp };
  const nextVersions = { ...versions, [version]: minApp };
  if (!running) return { manifest: next, versions: nextVersions, beta: next };
  const betaMin = compareDotted(beta.minAppVersion, minApp) > 0 ? beta.minAppVersion : minApp;
  return { manifest: next, versions: nextVersions, beta: { ...next, version: beta.version, minAppVersion: betaMin } };
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const readBeta = () => (existsSync("manifest-beta.json") ? readJson("manifest-beta.json") : null);
const json = (value) => JSON.stringify(value, null, 2) + "\n";

function main([command, arg]) {
  if (command === "prepare") {
    // Release workflow: check the tag; for a beta put manifest-beta.json in the place of manifest.json (in the CI
    // workspace only). Output for the next steps: prerelease=true|false.
    const plan = planRelease(arg, { manifest: readJson("manifest.json"), beta: readBeta() });
    if (plan.copy) copyFileSync("manifest-beta.json", "manifest.json");
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `prerelease=${plan.prerelease}\n`);
    else if (process.env.GITHUB_ACTIONS === "true") throw new Error("GITHUB_OUTPUT is not set");
    console.log(`${arg} matches ${plan.file}`);
  } else if (command === "check") {
    const problems = checkRepository({
      manifest: readJson("manifest.json"),
      pkg: readJson("package.json"),
      versions: readJson("versions.json"),
      beta: readBeta(),
    });
    if (problems.length) throw new Error(problems.join("\n"));
    console.log("manifest.json, versions.json and manifest-beta.json are fine");
  } else if (command === "beta") {
    // pnpm version:beta 1.1.0-beta.1 (without a version: manifest-beta.json back to manifest.json, no beta running)
    const manifest = readJson("manifest.json");
    const beta = arg ? buildBetaManifest(manifest, arg, readBeta() ?? manifest) : manifest;
    writeFileSync("manifest-beta.json", json(beta));
    console.log(`manifest-beta.json: ${beta.version}`);
  } else if (command === "release") {
    // `version` script of package.json: manifest.json, versions.json and manifest-beta.json for the new version
    // (from the argument, or from npm_package_version, which pnpm sets in every shell, also cmd.exe on Windows).
    const version = arg ?? process.env.npm_package_version;
    if (!version) throw new Error("release needs a version (or npm_package_version)");
    let next;
    try {
      next = afterRelease(readJson("manifest.json"), readBeta(), version, readJson("versions.json"));
    } catch (e) {
      throw new Error(
        `${e.message}\npackage.json may already carry ${version}: reset it with \`git checkout package.json\`.`,
      );
    }
    writeFileSync("manifest.json", json(next.manifest));
    writeFileSync("versions.json", json(next.versions));
    writeFileSync("manifest-beta.json", json(next.beta));
  } else {
    throw new Error("usage: release-manifest.mjs prepare <tag> | check | beta [version] | release [version]");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
