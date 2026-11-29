// Is this a new installation? One rule for everything that treats a new installation differently ("what is new", #196;
// the onboarding, #195). Pure, tests in tests/installState.test.ts.
import { LEGACY_KEYS } from "./localKeys";

/**
 * A new installation has no data.json and none of the device-local values that earlier versions write. A device with a
 * data.json, or with such a value, was used before. The test is made once at start, before anything is written.
 * `read` gives the stored value for a key of `LEGACY_KEYS` (null or undefined when there is none).
 */
export function isNewInstall(hasSettings: boolean, read: (key: string) => unknown): boolean {
  return !hasSettings && LEGACY_KEYS.every((k) => read(k) == null || read(k) === "");
}
