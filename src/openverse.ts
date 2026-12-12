// A freely licensed photo from Openverse (ADR 0013, #267), for a recipe saved from an AI idea when the user's provider
// cannot make pictures or the picture failed. Openverse (api.openverse.org, run by the WordPress project) needs no key
// and indexes only openly licensed images. The request carries one English search term and nothing else. The answer is
// untrusted: the plugin re-checks the licence (only CC0, public domain, CC BY and CC BY-SA), the size, the type and that
// the photo fits the term, and never uses Unsplash or Pexels. Pure, tests in tests/openverse.test.ts.
import { isPublicAddress } from "./network";
import { cleanName } from "./ingredientNames";

export const OPENVERSE_HOST = "https://api.openverse.org";

/** Licences the plugin accepts (reuse with attribution, also commercial): the API's filter and this list say the same. */
const LICENSES = ["cc0", "pdm", "by", "by-sa"];
const EXTENSIONS = ["jpg", "jpeg", "png", "webp"];
const REFUSED_SOURCES = /unsplash|pexels/i;
const MIN_WIDTH = 800;
/** Originals above these are not loaded (a phone pays for every byte, and the vault syncs the file): the smaller picture at Openverse stands in. */
const MAX_ORIGINAL_WIDTH = 4000;
const MAX_ORIGINAL_BYTES = 5_000_000;

export interface Photo {
  /** The image file. */
  url: string;
  /** The smaller picture at Openverse itself, the fallback if the file cannot be loaded. */
  thumbnail?: string;
  /** The page of the photo at its source (for the credit). */
  landing: string;
  title: string;
  creator: string;
  /** Licence id (`by`, `by-sa`, `cc0`, `pdm`) and version (e.g. "2.0"). */
  license: string;
  version: string;
}

/** The search: one term, openly licensed photographs only, no mature content. */
export function openverseRequest(query: string) {
  const q = new URLSearchParams({
    q: cleanName(query, 80),
    license: LICENSES.join(","),
    category: "photograph",
    mature: "false",
    page_size: "20",
  });
  return {
    url: `${OPENVERSE_HOST}/v1/images/?${q.toString()}`,
    method: "GET",
    headers: { Accept: "application/json" },
    throw: false,
  };
}

const str = (x: unknown) => (typeof x === "string" ? x : "");
const https = (x: unknown) => {
  const u = str(x);
  return u.startsWith("https://") && isPublicAddress(u) ? u : "";
};
const words = (q: string) =>
  q
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 3);

/** Whether enough words of the term are in the photo's title or tags (at least half): a photo of something else is no photo. */
function fits(o: Record<string, unknown>, query: string): boolean {
  const wanted = words(query);
  if (!wanted.length) return false;
  const tags = (Array.isArray(o.tags) ? o.tags : []).map((t) => str((t as Record<string, unknown>)?.name));
  const text = `${str(o.title)} ${tags.join(" ")}`.toLowerCase();
  return wanted.filter((w) => text.includes(w)).length >= Math.ceil(wanted.length / 2);
}

/** The first result (they come in order of fit) that passes every check, or undefined: nothing suitable. */
export function choosePhoto(json: unknown, query: string): Photo | undefined {
  const results = json && typeof json === "object" ? (json as { results?: unknown }).results : undefined;
  for (const x of Array.isArray(results) ? results : []) {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const license = str(o.license).toLowerCase();
    const version = str(o.license_version);
    const width = Number(o.width);
    const height = Number(o.height);
    const url = https(o.url);
    const landing = https(o.foreign_landing_url);
    if (!LICENSES.includes(license) || !/^\d\.\d$/.test(version) || !url || !landing) continue;
    if (!EXTENSIONS.includes(str(o.filetype).toLowerCase()) || o.mature === true) continue;
    if (!(width >= MIN_WIDTH) || !(height >= 400) || height > width * 1.1) continue;
    if (REFUSED_SOURCES.test(`${str(o.source)} ${str(o.provider)} ${landing}`) || !fits(o, query)) continue;
    const thumbUrl = https(o.thumbnail);
    const thumb = thumbUrl.startsWith(`${OPENVERSE_HOST}/`) ? thumbUrl : undefined;
    // The original is taken only when Openverse says it is small (bytes). Size missing or too big: its thumbnail, or skipped,
    // because requestUrl has no limit before the download.
    const bytes = typeof o.filesize === "number" ? o.filesize : Number(o.filesize ?? NaN);
    const known = Number.isFinite(bytes) && bytes > 0;
    const big = width > MAX_ORIGINAL_WIDTH || !known || bytes > MAX_ORIGINAL_BYTES;
    if (big && !thumb) continue;
    return {
      url: big ? (thumb as string) : url,
      thumbnail: big ? undefined : thumb,
      landing,
      title: cleanName(o.title, 100),
      creator: cleanName(o.creator, 80),
      license,
      version,
    };
  }
  return undefined;
}
