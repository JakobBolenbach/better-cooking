// "What is new" after an update (#196): which releases to tell about, the version comparison and the rule for a new
// installation. Pure functions without Obsidian, tests in tests/whatsNew.test.ts. The texts are src/strings/whatsNew.ts,
// the last seen version is kept per device in Obsidian's local storage (src/localStore.ts), not in data.json.
import type { Lang } from "./i18n";

/** The highlights of one release, a few lines per language. Patch releases have no entry and show nothing. */
export interface Release {
  version: string;
  en: string[];
  de: string[];
}

/** Key in the device storage (Obsidian's local storage). */
export const SEEN_KEY = "better-cooking-whats-new-seen";

/** The full changelog; opened only when the user clicks the link. */
export const CHANGELOG_URL = "https://github.com/JakobBolenbach/better-cooking/blob/main/CHANGELOG.md";

/**
 * Where an update from before this feature starts: a device with settings but no stored version ran 1.0.x, and 1.0.0
 * was the first public version. Releases after it are news for that user.
 */
export const BASELINE = "1.0.0";

const VERSION = /^\d+\.\d+\.\d+$/;

/** `x.y.z` as numbers; anything else (beta tags, empty) is no version. */
function parse(v: unknown): number[] | null {
  return typeof v === "string" && VERSION.test(v) ? v.split(".").map(Number) : null;
}

/** Negative if `a` is older than `b`, 0 if equal, positive if newer; a value that is no version counts as 0.0.0. */
export function compareVersions(a: unknown, b: unknown): number {
  const x = parse(a) ?? [0, 0, 0];
  const y = parse(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The stored value if it is a version, otherwise null (nothing stored, or garbage). */
export function readSeen(raw: unknown): string | null {
  return parse(raw) ? (raw as string) : null;
}

/** The lines of a release in a language; a language without lines falls back to English. */
export function releaseLines(r: Release, lang: Lang): string[] {
  return r[lang].length ? r[lang] : r.en;
}

/** Releases with an entry that are newer than `from` and not newer than `to`, newest first. */
export function releasesBetween(releases: readonly Release[], from: string, to: string): Release[] {
  return releases
    .filter((r) => parse(r.version) && compareVersions(r.version, from) > 0 && compareVersions(r.version, to) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * What to do at start (the plugin calls it once per start).
 * - `show`: the releases to tell about, newest first (empty: show nothing).
 * - `remember`: the version to store as seen right now, or null to store it only when the user closes the hint
 *   (and not at all when this version is not newer than the stored one: after a downgrade the newer version stays).
 *
 * Rule for a new installation: no stored version and no data.json (`hasSettings` false) means nothing was ever
 * set up here. It shows nothing and stores the current version (the onboarding, #195, is the welcome). A device with
 * a data.json but no stored version ran a version from before this feature and starts at `BASELINE`, so an update
 * from 1.0.x tells about everything since 1.0.0 that has an entry. Patch releases without an entry store the version
 * silently. With the setting off nothing is shown, and the version is stored as seen so that turning the setting on
 * later does not bring back old news.
 */
export function whatsNewPlan(o: {
  seen: unknown;
  current: string;
  hasSettings: boolean;
  enabled: boolean;
  releases: readonly Release[];
}): { show: Release[]; remember: string | null } {
  const seen = readSeen(o.seen);
  if (!parse(o.current)) return { show: [], remember: null };
  if (!seen && !o.hasSettings) return { show: [], remember: o.current };
  const from = seen ?? BASELINE;
  if (compareVersions(o.current, from) <= 0) return { show: [], remember: null };
  const show = o.enabled ? releasesBetween(o.releases, from, o.current) : [];
  return { show, remember: show.length ? null : o.current };
}
