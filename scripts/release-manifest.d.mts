export interface Manifest {
  version: string;
  [key: string]: unknown;
}
export function parseVersion(version: string): { core: number[]; pre: string | null };
export function isBeta(version: string): boolean;
export function compareCore(a: string, b: string): number;
export function manifestFileFor(tag: string): "manifest.json" | "manifest-beta.json";
export function checkTag(tag: string, manifest: Manifest): void;
export function buildBetaManifest(manifest: Manifest, version: string): Manifest;
export function checkBetaManifest(manifest: Manifest, beta: Manifest): string[];
