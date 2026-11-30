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

/** The full changelog; opened only when the user clicks the link. */
export const CHANGELOG_URL = "https://github.com/JakobBolenbach/better-cooking/blob/main/CHANGELOG.md";

/**
 * Where an update from before this feature starts: a device with settings but no stored version ran 1.0.x, and 1.0.0
 * was the first public version. Releases after it are news for that user.
 */
export const BASELINE = "1.0.0";

const VERSION = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

/** `x.y.z` as numbers; a pre-release suffix (`-beta.1`) is ignored, anything else (empty, text) is no version. */
function parse(v: unknown): number[] | null {
  const m = typeof v === "string" ? VERSION.exec(v) : null;
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/**
 * The version a pre-release counts as: `1.1.0-beta.1` is `1.1.0`, so a tester sees the news of 1.1.0 with the beta
 * and nothing again with the final release. Null when it is no version.
 */
export function coreVersion(v: unknown): string | null {
  const n = parse(v);
  return n ? n.join(".") : null;
}

/** Negative if `a` is older than `b`, 0 if equal (also a beta and its release), positive if newer; no version counts as 0.0.0. */
export function compareVersions(a: unknown, b: unknown): number {
  const x = parse(a) ?? [0, 0, 0];
  const y = parse(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The stored value as a version (its core), otherwise null (nothing stored, or garbage). */
export function readSeen(raw: unknown): string | null {
  return coreVersion(raw);
}

/** The lines of a release in a language. */
export function releaseLines(r: Release, lang: Lang): string[] {
  return r[lang];
}

/** Releases with an entry that are newer than `from` and not newer than `to`, newest first. */
export function releasesBetween(releases: readonly Release[], from: string, to: string): Release[] {
  return releases
    .filter((r) => parse(r.version) && compareVersions(r.version, from) > 0 && compareVersions(r.version, to) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * What to do at start (the plugin calls it once per start). `current` may be a pre-release: it counts as its core.
 * - `show`: the releases to tell about, newest first (empty: show nothing).
 * - `remember`: the version to store as seen right now, or null to store it only when the user closes the hint
 *   (and not at all when this version is not newer than the stored one: after a downgrade the newer version stays).
 *
 * Rule for a new installation: no stored version and `newInstall` (no data.json and no device-local value of an
 * earlier version) means nothing was ever set up here. It shows nothing and stores the current version (the
 * onboarding, #195, is the welcome). Any other device without a stored version ran a version from before this feature
 * and starts at `BASELINE`, so an update
 * from 1.0.x tells about everything since 1.0.0 that has an entry. Patch releases without an entry store the version
 * silently. With the setting off nothing is shown, and the version is stored as seen so that turning the setting on
 * later does not bring back old news.
 */
export function whatsNewPlan(o: {
  seen: unknown;
  current: string;
  /** `isNewInstall` (src/installState.ts). */
  newInstall: boolean;
  enabled: boolean;
  releases: readonly Release[];
}): { show: Release[]; remember: string | null } {
  const seen = readSeen(o.seen);
  const current = coreVersion(o.current);
  if (!current) return { show: [], remember: null };
  if (!seen && o.newInstall) return { show: [], remember: current };
  const from = seen ?? BASELINE;
  if (compareVersions(current, from) <= 0) return { show: [], remember: null };
  const show = o.enabled ? releasesBetween(o.releases, from, current) : [];
  // A pre-release without an entry yet (1.2.0-beta.1 before the entry of 1.2.0): store nothing, so the final release still tells.
  const waits = o.enabled && coreVersion(o.current) !== o.current;
  return { show, remember: show.length || waits ? null : current };
}
