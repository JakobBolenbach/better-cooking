// Runs on `pnpm version <patch|minor|major>`: copies the version from package.json into manifest.json, adds it with
// minAppVersion to versions.json (Obsidian picks the matching release from it) and brings manifest-beta.json along:
// the regular release ends a running beta, a beta of a later version stays (rules in scripts/release-manifest.mjs).
import { execFileSync } from "node:child_process";

const version = process.env.npm_package_version;
if (!version) throw new Error("npm_package_version fehlt; über `pnpm version` aufrufen.");
execFileSync(process.execPath, [new URL("./release-manifest.mjs", import.meta.url).pathname, "release", version], {
  stdio: "inherit",
});
