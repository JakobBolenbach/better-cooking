export interface Manifest {
  version: string;
  minAppVersion: string;
  [key: string]: unknown;
}
export interface Repository {
  manifest: Manifest & { id: string; description: string };
  pkg: { version: string };
  versions: Record<string, string>;
  beta: Manifest | null;
}
export function parseVersion(version: string): { core: number[]; pre: string | null };
export function parseBeta(version: string): { core: number[]; n: number };
export function isBeta(version: string): boolean;
export function compareCore(a: string, b: string): number;
export function compareDotted(a: string, b: string): number;
export function compareVersions(a: string, b: string): number;
export function manifestFileFor(tag: string): "manifest.json" | "manifest-beta.json";
export function checkTag(tag: string, manifest: Manifest): void;
export function buildBetaManifest(manifest: Manifest, version: string, previous?: Manifest): Manifest;
export function checkBetaManifest(manifest: Manifest, beta: Manifest): string[];
export function checkRepository(repository: Repository): string[];
export function planRelease(
  tag: string,
  files: { manifest: Manifest; beta: Manifest | null },
): { file: string; copy: boolean; prerelease: boolean };
export function afterRelease(
  manifest: Manifest,
  beta: Manifest | null,
  version: string,
  versions?: Record<string, string>,
): { manifest: Manifest; versions: Record<string, string>; beta: Manifest };
