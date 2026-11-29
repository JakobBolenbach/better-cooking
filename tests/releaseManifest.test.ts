import { describe, expect, it } from "vitest";
import {
  buildBetaManifest,
  checkBetaManifest,
  checkTag,
  compareCore,
  isBeta,
  manifestFileFor,
  parseVersion,
} from "../scripts/release-manifest.mjs";

const manifest = { id: "x", version: "1.0.3", minAppVersion: "1.11.4", isDesktopOnly: false };

describe("release tags and manifests", () => {
  it("a hyphen makes a beta", () => {
    expect(isBeta("1.1.0-beta.1")).toBe(true);
    expect(isBeta("1.1.0")).toBe(false);
    expect(manifestFileFor("1.1.0-beta.1")).toBe("manifest-beta.json");
    expect(manifestFileFor("1.1.0")).toBe("manifest.json");
  });

  it("rejects what is no version", () => {
    for (const bad of ["v1.0.0", "1.0", "1.0.0-", "1.0.0+build", "1.0.0-beta..1", ""]) {
      expect(() => parseVersion(bad), bad).toThrow();
    }
  });

  it("compares x.y.z numerically", () => {
    expect(compareCore("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareCore("1.1.0-beta.2", "1.1.0")).toBe(0);
    expect(compareCore("1.0.3", "1.1.0-beta.1")).toBeLessThan(0);
  });

  it("a regular tag must equal manifest.json, a beta tag manifest-beta.json", () => {
    expect(() => checkTag("1.0.3", manifest)).not.toThrow();
    expect(() => checkTag("1.0.4", manifest)).toThrow(/manifest\.json/);
    expect(() => checkTag("1.1.0-beta.1", { ...manifest, version: "1.1.0-beta.1" })).not.toThrow();
    expect(() => checkTag("1.1.0-beta.2", { ...manifest, version: "1.1.0-beta.1" })).toThrow(/manifest-beta\.json/);
  });

  it("builds the beta manifest from manifest.json with only the version changed", () => {
    expect(buildBetaManifest(manifest, "1.1.0-beta.1")).toEqual({ ...manifest, version: "1.1.0-beta.1" });
    expect(() => buildBetaManifest(manifest, "1.1.0")).toThrow(/no beta/);
    expect(() => buildBetaManifest(manifest, "1.0.3-beta.1")).toThrow(/after the public/);
    expect(() => buildBetaManifest(manifest, "1.0.2-beta.1")).toThrow(/after the public/);
  });

  it("checks manifest-beta.json against manifest.json", () => {
    expect(checkBetaManifest(manifest, { ...manifest })).toEqual([]);
    expect(checkBetaManifest(manifest, { ...manifest, version: "1.1.0-beta.1" })).toEqual([]);
    expect(checkBetaManifest(manifest, { ...manifest, version: "1.1.0" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...manifest, version: "0.9.0-beta.1" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...manifest, minAppVersion: "1.0.0" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...manifest, id: "y" })).toHaveLength(1);
  });
});
