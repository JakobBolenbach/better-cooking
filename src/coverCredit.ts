// The line under a cover picture that says where it comes from (ADR 0013, #267): a picture the own AI made, a freely
// licensed photo with author, licence and links, or the built-in illustration. A quote line (`> …`) in the note's own
// language: the plugin's readers skip it like any quote, and the user can edit or delete it. Pure, tests in
// tests/coverCredit.test.ts.
import type { NoteLang } from "./noteFormat";
import { cleanName } from "./ingredientNames";
import { defuseInline } from "./lineEscape";
import type { Photo } from "./openverse";

export type CoverOrigin = { kind: "ai"; model: string } | { kind: "photo"; photo: Photo } | { kind: "drawing" };

const LICENSE_URL: Record<string, (v: string) => string> = {
  by: (v) => `https://creativecommons.org/licenses/by/${v}/`,
  "by-sa": (v) => `https://creativecommons.org/licenses/by-sa/${v}/`,
  cc0: () => "https://creativecommons.org/publicdomain/zero/1.0/",
  pdm: () => "https://creativecommons.org/publicdomain/mark/1.0/",
};

/** "CC BY 2.0", "CC0 1.0", "Public Domain Mark 1.0". */
export function licenseName(license: string, version: string): string {
  if (license === "cc0") return "CC0 1.0";
  if (license === "pdm") return "Public Domain Mark 1.0";
  return `CC ${license.toUpperCase()} ${version}`;
}

const href = (u: string) =>
  u.replace(/[()<>\s]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);

/** The credit of a photo: title, author, licence (linked to the licence text) and the source page. */
export function photoCredit(p: Photo, lang: NoteLang): string {
  const de = lang === "de";
  const licence = `[${licenseName(p.license, p.version)}](${href((LICENSE_URL[p.license] ?? LICENSE_URL.by)(p.version))})`;
  // Openverse's title and author are text of strangers: cut down, then made harmless like any imported text (no `::`, `%%`, links).
  const text = (s: string, max: number) => defuseInline(cleanName(s, max));
  const title = p.title ? ` ${de ? "„" : "“"}${text(p.title, 100)}${de ? "“" : "”"}` : "";
  const by = p.creator ? ` ${de ? "von" : "by"} ${text(p.creator, 80)}` : "";
  const source = `[${de ? "Quelle" : "Source"}](${href(p.landing)})`;
  return `> ${de ? "Foto" : "Photo"}:${title}${by}${title || by ? "," : ""} ${licence}, ${source} (Openverse)`;
}

/** The line for the note, or "" for none. */
export function coverCredit(o: CoverOrigin, lang: NoteLang): string {
  const de = lang === "de";
  if (o.kind === "photo") return photoCredit(o.photo, lang);
  if (o.kind === "ai")
    return `> ${de ? "Bild von deiner KI erzeugt" : "Picture made by your AI"}${o.model ? ` (${cleanName(o.model, 60)})` : ""}${de ? ", kein Foto des echten Gerichts." : ", not a photo of the real dish."}`;
  return `> ${de ? "Illustration von Better Cooking, kein Foto." : "Illustration by Better Cooking, not a photo."}`;
}

// The lines this plugin writes itself (de and en); any other quote under the cover (a callout, the user's own quote) is not a credit.
const OWN_CREDIT =
  /^(Foto|Photo):|^(Bild von deiner KI erzeugt|Picture made by your AI)|^Illustration (von|by) Better Cooking/;

/** The file name an embed `![[folder/name.jpg|600]]` points at, lowercase, or undefined for another line. */
function embedTarget(line: string): string | undefined {
  const m = /^!\[\[([^\]|#]+)/.exec(line.trim());
  return m ? m[1].trim().split("/").pop()!.toLowerCase() : undefined;
}

/** The credit line directly under the cover embed in a note's header lines (after one blank line at most), without `> `. */
export function creditAfterImage(header: string[], image: string | undefined): string | undefined {
  if (!image) return undefined;
  const name = image.split("/").pop()!.toLowerCase();
  const at = header.findIndex((z) => embedTarget(z) === name);
  if (at < 0) return undefined;
  let i = at + 1;
  while (i < header.length && !header[i].trim()) i++;
  const m = /^>\s?(.+)$/.exec((header[i] ?? "").trim());
  return m && m[1].length <= 500 && OWN_CREDIT.test(m[1].trim()) ? m[1].trim() : undefined;
}

export type CreditPart = { text: string; href?: string };

/** The credit line as text and https links (for the caption under the picture); nothing else of its Markdown is read. */
export function creditParts(line: string): CreditPart[] {
  const parts: CreditPart[] = [];
  let last = 0;
  for (const m of line.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g)) {
    if (m.index > last) parts.push({ text: line.slice(last, m.index) });
    parts.push({ text: m[1], href: m[2] });
    last = m.index + m[0].length;
  }
  if (last < line.length) parts.push({ text: line.slice(last) });
  return parts;
}
