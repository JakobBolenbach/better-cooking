import { describe, expect, it } from "vitest";
import {
  afterRelease,
  buildBetaManifest,
  checkBetaManifest,
  checkRepository,
  checkTag,
  compareDotted,
  compareVersions,
  isBeta,
  manifestFileFor,
  parseBeta,
  parseVersion,
  planRelease,
} from "../scripts/release-manifest.mjs";
import { makeNotice } from "../scripts/notice.mjs";

const manifest = { id: "x", version: "1.0.3", minAppVersion: "1.11.4", description: "Short.", isDesktopOnly: false };
const beta1 = { ...manifest, version: "1.1.0-beta.1" };

describe("tags and versions", () => {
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

  it("betas are x.y.z-beta.n without a leading zero", () => {
    expect(parseBeta("1.1.0-beta.0").n).toBe(0);
    for (const bad of ["1.1.0", "1.1.0-rc.1", "1.1.0-beta", "1.1.0-beta.01", "1.1.0-beta.1.2"]) {
      expect(() => parseBeta(bad), bad).toThrow();
    }
    expect(() => checkTag("1.1.0-rc.1", { ...manifest, version: "1.1.0-rc.1" })).toThrow(/beta/);
  });

  it("orders versions numerically, betas before their release", () => {
    expect(compareVersions("1.1.0-beta.10", "1.1.0-beta.2")).toBeGreaterThan(0);
    expect(compareVersions("1.1.0-beta.2", "1.1.0")).toBeLessThan(0);
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.3", "1.0.3")).toBe(0);
    expect(compareDotted("1.11.4", "1.9.12")).toBeGreaterThan(0);
  });

  it("a regular tag must equal manifest.json, a beta tag manifest-beta.json", () => {
    expect(() => checkTag("1.0.3", manifest)).not.toThrow();
    expect(() => checkTag("1.0.4", manifest)).toThrow(/manifest\.json/);
    expect(() => checkTag("1.1.0-beta.1", beta1)).not.toThrow();
    expect(() => checkTag("1.1.0-beta.2", beta1)).toThrow(/manifest-beta\.json/);
  });
});

describe("beta manifest", () => {
  it("is manifest.json with another version", () => {
    expect(buildBetaManifest(manifest, "1.1.0-beta.1")).toEqual(beta1);
    expect(() => buildBetaManifest(manifest, "1.1.0")).toThrow(/beta/);
    expect(() => buildBetaManifest(manifest, "1.0.3-beta.1")).toThrow(/after the public/);
  });

  it("must be higher than the running beta", () => {
    expect(buildBetaManifest(manifest, "1.1.0-beta.10", { ...beta1, version: "1.1.0-beta.2" }).version).toBe(
      "1.1.0-beta.10",
    );
    expect(() => buildBetaManifest(manifest, "1.1.0-beta.1", { ...beta1, version: "1.1.0-beta.2" })).toThrow(/higher/);
    expect(() => buildBetaManifest(manifest, "1.1.0-beta.2", { ...beta1, version: "1.1.0-beta.2" })).toThrow(/higher/);
    expect(buildBetaManifest(manifest, "1.2.0-beta.1", { ...beta1, version: "1.1.0-beta.2" }).version).toBe(
      "1.2.0-beta.1",
    );
  });

  it("keeps a higher minAppVersion of the running beta", () => {
    const running = { ...beta1, minAppVersion: "1.12.0" };
    expect(buildBetaManifest(manifest, "1.1.0-beta.2", running).minAppVersion).toBe("1.12.0");
  });

  it("is checked against manifest.json", () => {
    expect(checkBetaManifest(manifest, { ...manifest })).toEqual([]);
    expect(checkBetaManifest(manifest, beta1)).toEqual([]);
    expect(checkBetaManifest(manifest, { ...beta1, minAppVersion: "1.12.0" })).toEqual([]);
    expect(checkBetaManifest(manifest, { ...beta1, minAppVersion: "1.0.0" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...manifest, minAppVersion: "1.12.0" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...manifest, version: "1.1.0" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...manifest, version: "0.9.0-beta.1" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...manifest, id: "y" })).toHaveLength(1);
    expect(checkBetaManifest(manifest, { ...beta1, extra: 1 })).toHaveLength(1);
  });

  it("compares fields regardless of key order", () => {
    const reordered = Object.fromEntries(Object.entries(beta1).reverse()) as typeof beta1;
    expect(checkBetaManifest(manifest, reordered)).toEqual([]);
    const nested = { ...manifest, tags: { a: 1, b: [1, 2] } };
    expect(checkBetaManifest(nested, { ...nested, tags: { b: [1, 2], a: 1 }, version: "1.1.0-beta.1" })).toEqual([]);
    expect(checkBetaManifest(nested, { ...nested, tags: { a: 1, b: [2, 1] } })).toHaveLength(1);
  });
});

describe("repository check", () => {
  const repo = { manifest, pkg: { version: "1.0.3" }, versions: { "1.0.3": "1.11.4" }, beta: { ...manifest } };
  it("accepts a consistent repository", () => {
    expect(checkRepository(repo)).toEqual([]);
  });
  it("names each problem", () => {
    expect(checkRepository({ ...repo, pkg: { version: "1.0.4" } })).toHaveLength(1);
    expect(checkRepository({ ...repo, versions: {} })).toHaveLength(1);
    expect(
      checkRepository({
        ...repo,
        manifest: { ...manifest, id: "obsidian-x" },
        beta: { ...manifest, id: "obsidian-x" },
      }),
    ).toHaveLength(1);
    expect(
      checkRepository({
        ...repo,
        manifest: { ...manifest, description: "x".repeat(251) },
        beta: { ...manifest, description: "x".repeat(251) },
      }),
    ).toHaveLength(1);
  });
  it("points to pnpm version:beta if manifest-beta.json is missing", () => {
    expect(checkRepository({ ...repo, beta: null }).join()).toMatch(/pnpm version:beta/);
  });
});

describe("release plan for a tag", () => {
  it("regular tag: manifest.json, no pre-release, no copy", () => {
    expect(planRelease("1.0.3", { manifest, beta: null })).toEqual({
      file: "manifest.json",
      copy: false,
      prerelease: false,
    });
    expect(() => planRelease("1.0.4", { manifest, beta: null })).toThrow(/manifest\.json/);
  });
  it("beta tag: manifest-beta.json becomes the release manifest, pre-release", () => {
    expect(planRelease("1.1.0-beta.1", { manifest, beta: beta1 })).toEqual({
      file: "manifest-beta.json",
      copy: true,
      prerelease: true,
    });
    expect(() => planRelease("1.1.0-beta.2", { manifest, beta: beta1 })).toThrow(/manifest-beta\.json/);
  });
  it("beta tag: the beta manifest must also fit manifest.json", () => {
    expect(() => planRelease("1.1.0-beta.1", { manifest, beta: { ...beta1, id: "y" } })).toThrow(/differs/);
  });
  it("beta tag without manifest-beta.json: clear message", () => {
    expect(() => planRelease("1.1.0-beta.1", { manifest, beta: null })).toThrow(/pnpm version:beta/);
  });
  it("beta tag not in the form -beta.n", () => {
    expect(() => planRelease("1.1.0-rc.1", { manifest, beta: { ...beta1, version: "1.1.0-rc.1" } })).toThrow(/beta/);
  });
});

describe("regular release and manifest-beta.json", () => {
  it("ends a running beta of that version or an earlier one", () => {
    const next = afterRelease(manifest, beta1, "1.1.0", { "1.0.3": "1.11.4" });
    expect(next.manifest).toEqual({ ...manifest, version: "1.1.0" });
    expect(next.versions).toEqual({ "1.0.3": "1.11.4", "1.1.0": "1.11.4" });
    expect(next.beta).toEqual(next.manifest);
    expect(afterRelease(manifest, { ...manifest }, "1.0.4").beta.version).toBe("1.0.4");
    expect(afterRelease(manifest, null, "1.0.4").beta.version).toBe("1.0.4");
  });
  it("moves the minAppVersion of the ended beta into manifest.json", () => {
    const next = afterRelease(manifest, { ...beta1, minAppVersion: "1.12.0" }, "1.1.0");
    expect(next.manifest.minAppVersion).toBe("1.12.0");
    expect(next.beta.minAppVersion).toBe("1.12.0");
    expect(next.versions["1.1.0"]).toBe("1.12.0");
  });
  it("refuses a beta version for a regular release", () => {
    expect(() => afterRelease(manifest, null, "1.1.0-beta.1")).toThrow(/pnpm version:beta/);
  });
  it("keeps a beta of a later version (hotfix next to a beta)", () => {
    const running = { ...beta1, version: "1.1.0-beta.2", minAppVersion: "1.12.0" };
    const next = afterRelease(manifest, running, "1.0.4");
    expect(next.manifest).toEqual({ ...manifest, version: "1.0.4" });
    expect(next.beta).toEqual({ ...manifest, version: "1.1.0-beta.2", minAppVersion: "1.12.0" });
  });
});

describe("betas only through version:beta", () => {
  const repo = { manifest, pkg: { version: "1.0.3" }, versions: { "1.0.3": "1.11.4" }, beta: { ...manifest } };
  it("a hyphen in manifest.json, package.json or versions.json is a problem", () => {
    const m = { ...manifest, version: "1.1.0-beta.1" };
    expect(
      checkRepository({
        ...repo,
        manifest: m,
        pkg: { version: "1.1.0-beta.1" },
        versions: { "1.1.0-beta.1": "1.11.4" },
        beta: m,
      }).filter((p) => /version:beta/.test(p)),
    ).toHaveLength(3);
    expect(checkRepository({ ...repo, pkg: { version: "1.0.3-beta.1" } }).join()).toMatch(
      /package\.json.*version:beta/,
    );
    expect(checkRepository({ ...repo, versions: { ...repo.versions, "1.1.0-beta.1": "1.11.4" } }).join()).toMatch(
      /versions\.json.*version:beta/,
    );
  });
});

describe("minAppVersion", () => {
  it("must be a dotted number, an error instead of NaN", () => {
    expect(() => compareDotted("1.x", "1.0")).toThrow(/not a version number/);
    expect(checkBetaManifest(manifest, { ...beta1, minAppVersion: "latest" }).join()).toMatch(/minAppVersion/);
    expect(() => buildBetaManifest({ ...manifest, minAppVersion: "abc" }, "1.1.0-beta.1")).toThrow(/version number/);
    expect(
      checkRepository({
        manifest: { ...manifest, minAppVersion: "abc" },
        pkg: { version: "1.0.3" },
        versions: { "1.0.3": "abc" },
        beta: { ...manifest, minAppVersion: "abc" },
      }).join(),
    ).toMatch(/minAppVersion/);
  });
});

describe("licence notice", () => {
  it("names the given version in the title and the source link", () => {
    const n = makeNotice("1.1.0-beta.1");
    expect(n).toContain("Better Cooking 1.1.0-beta.1 |");
    expect(n).toContain("/tree/1.1.0-beta.1");
    expect(n).toContain("SPDX-License-Identifier: AGPL-3.0-or-later");
  });
});
