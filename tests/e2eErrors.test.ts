import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isIgnoredError, isPluginError } from "../dev/e2e/errors.mjs";
import { assertThrowaway } from "../dev/e2e/obsidian.mjs";

describe("e2e console errors", () => {
  it("recognises the plugin's real log prefix", () => {
    expect(isPluginError({ text: "Better Cooking: could not read recipe", where: "" })).toBe(true);
    expect(
      isPluginError({ text: "boom", where: "app://obsidian.md/.obsidian/plugins/better-cooking/main.js:12" }),
    ).toBe(true);
    expect(isPluginError({ text: "x", where: "pageerror", stack: "at f (plugins/better-cooking/main.js:1:1)" })).toBe(
      true,
    );
    expect(isPluginError({ text: "Some other error", where: "app://obsidian.md/app.js:1" })).toBe(false);
  });

  it("ignores only known noise, never the plugin's errors", () => {
    expect(isIgnoredError({ text: "Failed to load resource: net::ERR_NAME_NOT_RESOLVED", where: "" })).toBe(true);
    expect(isIgnoredError({ text: "TypeError: x is undefined", where: "" })).toBe(false);
    expect(
      isIgnoredError({ text: "Better Cooking: Failed to load resource: net::ERR_NAME_NOT_RESOLVED", where: "" }),
    ).toBe(false);
  });
});

describe("e2e safety check", () => {
  const tmp: string[] = [];
  afterEach(() => tmp.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
  const mkRepo = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "bc-e2e-"));
    tmp.push(d);
    return d;
  };

  it("accepts only <repo>/dev/e2e/.run", () => {
    const repo = mkRepo();
    expect(() => assertThrowaway(path.join(repo, "dev", "e2e", ".run"), repo)).not.toThrow();
    expect(() => assertThrowaway(repo, repo)).toThrow(/refusing/);
    expect(() => assertThrowaway(os.homedir(), repo)).toThrow(/refusing/);
    expect(() => assertThrowaway(path.join(repo, "other", ".run"), repo)).toThrow(/refusing/);
  });

  it("refuses a checkout inside a vault", () => {
    const vault = mkRepo();
    fs.mkdirSync(path.join(vault, ".obsidian"));
    const repo = path.join(vault, "code", "better-cooking");
    expect(() => assertThrowaway(path.join(repo, "dev", "e2e", ".run"), repo)).toThrow(/vault/);
  });
});
