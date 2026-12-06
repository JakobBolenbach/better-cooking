// Is this a new installation? One rule for everything that treats a new installation differently ("what is new", #196;
// the onboarding, #195). Pure, tests in tests/installState.test.ts.
import type { App } from "obsidian";
import { LEGACY_KEYS, LOCAL_KEYS } from "./localKeys";
import { localStore, type LocalStore } from "./localStore";

/**
 * A new installation has no data.json and none of the device-local values that earlier versions write. A device with a
 * data.json, or with such a value, was used before. The test is made once at start, before anything is written.
 * `read` gives the stored value for a key of `LEGACY_KEYS` (null or undefined when there is none); a key that throws counts as used.
 */
export function isNewInstall(hasSettings: boolean, read: (key: string) => unknown): boolean {
  if (hasSettings) return false;
  // A storage that cannot be read tells nothing: better to tell an existing user about news than to hide them.
  const empty = (k: string) => {
    try {
      const v = read(k);
      return v == null || v === "";
    } catch {
      return false;
    }
  };
  return LEGACY_KEYS.every(empty);
}

/** The memory of a new install (ADR 0015 point 5): it lasts until the vault has decided the layout once, also over restarts that follow a saved setting. */
export function newInstallMemory(app: App, newInstall: boolean): LocalStore {
  const memory = localStore(app, LOCAL_KEYS.newInstallLayout);
  if (newInstall && !memory.load()) memory.save("1");
  return memory;
}
