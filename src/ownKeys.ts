// Helpers for objects whose keys come from untrusted content (itemprop names, JSON-LD keys, entity names).

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** False for keys that must never be used to assign on a plain object. */
export const isSafeKey = (key: string): boolean => !UNSAFE_KEYS.has(key);

/** True only for an own property, never for an inherited one (`toString`, `constructor` …). */
export const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** The own value of `key`, or undefined. */
export const ownValue = <T>(obj: Record<string, T>, key: string): T | undefined =>
  hasOwn(obj, key) ? obj[key] : undefined;

/** A record without a prototype, for keys that come from notes or stored data: `__proto__` and `constructor` are ordinary keys in it and nothing is inherited. */
export const dict = <T>(entries: Iterable<readonly [string, T]> = []): Record<string, T> =>
  Object.assign(Object.create(null) as Record<string, T>, Object.fromEntries(entries));
