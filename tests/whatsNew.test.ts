import { describe, expect, it } from "vitest";
import { compareVersions, coreVersion, readSeen, releasesBetween, whatsNewPlan, type Release } from "../src/whatsNew";
import { RELEASES } from "../src/strings/whatsNew";

const rel = (version: string): Release => ({ version, en: [`en ${version}`], de: [`de ${version}`] });
const RS = [rel("1.1.0"), rel("1.2.0"), rel("1.3.0")];
const plan = (o: Partial<Parameters<typeof whatsNewPlan>[0]>) =>
  whatsNewPlan({ seen: null, current: "1.1.0", newInstall: false, enabled: true, releases: RS, ...o });
const versions = (rs: Release[]) => rs.map((r) => r.version);

describe("compareVersions", () => {
  it("compares numbers, not text", () => {
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0.3", "1.0.3")).toBe(0);
    expect(compareVersions("0.9.9", "1.0.0")).toBeLessThan(0);
    expect(compareVersions("2.0.0", "1.99.99")).toBeGreaterThan(0);
  });
  it("counts something that is no version as 0.0.0", () => {
    expect(compareVersions("banana", "0.0.1")).toBeLessThan(0);
    expect(compareVersions(undefined, "0.0.0")).toBe(0);
  });
  it("counts a pre-release like its core", () => {
    expect(compareVersions("1.1.0-beta.1", "1.1.0")).toBe(0);
    expect(compareVersions("1.1.0-beta.2", "1.0.9")).toBeGreaterThan(0);
  });
});

describe("readSeen", () => {
  it("accepts a version and drops everything else", () => {
    expect(readSeen("1.0.3")).toBe("1.0.3");
    expect(readSeen("")).toBeNull();
    expect(readSeen(null)).toBeNull();
    expect(readSeen(3)).toBeNull();
    expect(readSeen("1.0")).toBeNull();
    expect(readSeen("v1.0.3")).toBeNull();
    expect(readSeen("1.1.0-beta.1")).toBe("1.1.0");
  });
});

describe("releasesBetween", () => {
  it("takes releases after `from` up to and including `to`, newest first", () => {
    expect(versions(releasesBetween(RS, "1.0.0", "1.2.5"))).toEqual(["1.2.0", "1.1.0"]);
    expect(versions(releasesBetween(RS, "1.1.0", "1.3.0"))).toEqual(["1.3.0", "1.2.0"]);
  });
  it("ignores an entry whose version is no version", () => {
    expect(releasesBetween([rel("soon")], "0.0.0", "9.9.9")).toEqual([]);
  });
});

describe("coreVersion", () => {
  it("drops a pre-release suffix and rejects what is no version", () => {
    expect(coreVersion("1.1.0-beta.1")).toBe("1.1.0");
    expect(coreVersion("1.1.0")).toBe("1.1.0");
    expect(coreVersion("1.1")).toBeNull();
    expect(coreVersion(null)).toBeNull();
  });
});

describe("whatsNewPlan", () => {
  it("new installation (no data.json, nothing stored): shows nothing, remembers the current version", () => {
    expect(plan({ newInstall: true })).toEqual({ show: [], remember: "1.1.0" });
  });
  it("existing user from 1.0.x without a stored version: shows everything since 1.0.0, remembers on close", () => {
    const r = plan({ current: "1.2.0" });
    expect(versions(r.show)).toEqual(["1.2.0", "1.1.0"]);
    expect(r.remember).toBeNull();
  });
  it("a stored version wins over the missing data.json", () => {
    expect(versions(plan({ seen: "1.0.5", newInstall: true }).show)).toEqual(["1.1.0"]);
  });
  it("shows only what is newer than the stored version", () => {
    expect(versions(plan({ seen: "1.1.0", current: "1.3.0" }).show)).toEqual(["1.3.0", "1.2.0"]);
  });
  it("does not show a release that is newer than the installed version", () => {
    expect(plan({ current: "1.0.3" })).toEqual({ show: [], remember: "1.0.3" });
  });
  it("a patch release without an entry shows nothing and remembers the version", () => {
    expect(plan({ seen: "1.1.0", current: "1.1.1" })).toEqual({ show: [], remember: "1.1.1" });
  });
  it("the same version again shows nothing and stores nothing", () => {
    expect(plan({ seen: "1.1.0" })).toEqual({ show: [], remember: null });
  });
  it("a downgrade shows nothing and keeps the newer stored version", () => {
    expect(plan({ seen: "1.3.0", current: "1.2.0" })).toEqual({ show: [], remember: null });
  });
  it("setting off: shows nothing and remembers the version, so turning it on later brings no old news", () => {
    expect(plan({ enabled: false })).toEqual({ show: [], remember: "1.1.0" });
  });
  it("garbage in the storage counts as nothing stored", () => {
    expect(versions(plan({ seen: "banana" }).show)).toEqual(["1.1.0"]);
    expect(plan({ seen: "banana", newInstall: true })).toEqual({ show: [], remember: "1.1.0" });
  });
  it("a current version that is no version shows and stores nothing", () => {
    expect(plan({ current: "banana" })).toEqual({ show: [], remember: null });
  });
  it("a beta counts as its core: it shows the news of that release, and stores the core", () => {
    const r = plan({ current: "1.1.0-beta.1", seen: "1.0.3" });
    expect(versions(r.show)).toEqual(["1.1.0"]);
    expect(r.remember).toBeNull();
    expect(plan({ current: "1.2.0-beta.3", seen: "1.0.3" }).show.map((x) => x.version)).toEqual(["1.2.0", "1.1.0"]);
    expect(plan({ current: "1.1.0-beta.1", newInstall: true })).toEqual({ show: [], remember: "1.1.0" });
  });
  it("a beta without an entry yet stores nothing, so the final release still tells", () => {
    expect(plan({ current: "1.2.0-beta.1", seen: "1.1.0", releases: [rel("1.1.0")] })).toEqual({
      show: [],
      remember: null,
    });
    expect(plan({ current: "1.2.0-beta.1", seen: "1.1.0", releases: [rel("1.1.0")], enabled: false }).remember).toBe(
      "1.2.0",
    );
  });
  it("after a beta was seen, the final release shows nothing again", () => {
    expect(plan({ current: "1.1.0", seen: "1.1.0" })).toEqual({ show: [], remember: null });
  });
});

describe("the entries in src/strings/whatsNew.ts", () => {
  it("have a version x.y.z, no duplicates, newest first, and lines in both languages", () => {
    const vs = RELEASES.map((r) => r.version);
    for (const v of vs) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(new Set(vs).size).toBe(vs.length);
    expect(vs).toEqual([...vs].sort((a, b) => compareVersions(b, a)));
    for (const r of RELEASES) {
      expect(r.en.length).toBeGreaterThan(0);
      expect(r.de.length).toBe(r.en.length);
      for (const l of [...r.en, ...r.de]) expect(l.trim()).not.toBe("");
    }
  });
});
