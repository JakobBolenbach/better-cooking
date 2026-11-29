// Copyright and license notice for the head of main.js and styles.css; the version comes from package.json.
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

export const versionNotice = [
  `Better Cooking ${version}`,
  "Copyright (c) 2026 Jakob Bolenbach",
  "SPDX-License-Identifier: AGPL-3.0-or-later",
  "This program comes with ABSOLUTELY NO WARRANTY.",
  "License: https://www.gnu.org/licenses/agpl-3.0.html",
  `Source: https://github.com/JakobBolenbach/better-cooking/tree/${version}`,
].join(" | ");
