import { describe, expect, it } from "vitest";
import { isNewInstall } from "../src/installState";
import { LEGACY_KEYS, LOCAL_KEYS } from "../src/localKeys";

const nothing = () => undefined;

describe("isNewInstall", () => {
  it("is new without a data.json and without any device-local value", () => {
    expect(isNewInstall(false, nothing)).toBe(true);
    expect(isNewInstall(false, () => null)).toBe(true);
  });
  it("is not new with a data.json", () => {
    expect(isNewInstall(true, nothing)).toBe(false);
  });
  it("is not new when an earlier version left a device-local value, even without a data.json", () => {
    for (const key of LEGACY_KEYS) expect(isNewInstall(false, (k) => (k === key ? "x" : undefined))).toBe(false);
  });
  it("a storage that throws counts as used before", () => {
    expect(
      isNewInstall(false, () => {
        throw new Error("blocked");
      }),
    ).toBe(false);
  });
  it("an empty string counts as nothing", () => {
    expect(isNewInstall(false, () => "")).toBe(true);
  });
  it("the key of this feature is no sign of an older version", () => {
    expect(LEGACY_KEYS).not.toContain(LOCAL_KEYS.whatsNewSeen);
    expect(isNewInstall(false, (k) => (k === LOCAL_KEYS.whatsNewSeen ? "1.1.0" : undefined))).toBe(true);
  });
  it("the keys are unique and carry the plugin prefix", () => {
    expect(new Set(LEGACY_KEYS).size).toBe(LEGACY_KEYS.length);
    for (const k of Object.values(LOCAL_KEYS)) expect(k).toMatch(/^better-cooking-/);
  });
});
