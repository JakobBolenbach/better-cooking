// Copyright and license notice for the head of main.js and styles.css. The version comes from manifest.json: for a
// regular release it equals package.json, for a beta the release workflow has put the beta manifest in its place, so the
// source link points to the tag of the beta.
import { readFileSync } from "node:fs";

export function makeNotice(version) {
  return [
    `Better Cooking ${version}`,
    "Copyright (c) 2026 Jakob Bolenbach",
    "SPDX-License-Identifier: AGPL-3.0-or-later",
    "This program comes with ABSOLUTELY NO WARRANTY.",
    "License: https://www.gnu.org/licenses/agpl-3.0.html",
    `Source: https://github.com/JakobBolenbach/better-cooking/tree/${version}`,
  ].join(" | ");
}

const { version } = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

export const versionNotice = makeNotice(version);
