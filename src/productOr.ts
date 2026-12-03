// A retailer title with "oder" ("Pfirsiche oder Birnen", "Zimt- oder Rumstollen") offers several products: each part is judged on its own
// (src/productMatch.ts). Pure; tested in tests/productOr.test.ts.

/** The words that join the parts of a list; src/stepFilter.ts completes elided stems of recipe texts with the same ones. */
export const LIST_SEPARATORS = "oder|und|bzw\\.?|sowie";
/** An elided stem ("Zimt-") has at least this many letters; shared with src/stepFilter.ts. */
export const MIN_STEM = 3;

const OR = /\s+oder\s+/iu;
/** "Zimt-, Mohn- und Rumstollen", "Zimt-/Rumstollen": after an elided stem the comma, the slash and the other separators read as "oder". */
const ELIDED = new RegExp(`(\\p{L}{${MIN_STEM},}-)(?:\\s*[,/]\\s*|\\s+(?:${LIST_SEPARATORS})\\s+)(?=\\p{L})`, "giu");
const MIN_HEAD = 4;
/** The first component of the next word that the stem replaces is about as long as the stem: this many letters more or less. */
const SPREAD = 2;

/** The cuts a stem can take: the head of `word` from a first component about as long as the stem ("Weizen-" with "Dinkelvollkornmehl" cuts near 6, never at "mehl"). */
function heads(stem: string, word: string): string[] {
  const out: string[] = [];
  const from = Math.max(MIN_STEM, stem.length - SPREAD);
  for (let at = from; at <= stem.length + SPREAD && at + MIN_HEAD <= word.length; at++) out.push(word.slice(at));
  return out;
}

/** The first word of the first part from `from` on that is no elided stem itself, without its own elided beginning ("Rum-Zimtstollen" gives "Zimtstollen"). */
function headWord(parts: string[], from: number): string {
  const next = parts.slice(from).find((p) => !/-$/.test(p)) ?? "";
  const first = next.split(/\s+/)[0] ?? "";
  return first.slice(first.lastIndexOf("-") + 1);
}

/**
 * The texts a title with "oder" offers, one per part; `[]` for a title without "oder" and without an elided stem, or one that would give a part
 * without words. An elided stem ("Zimt-") is completed with the head of the next part's first word; where the head starts is not known, so
 * the cuts near the stem's length each give a text ("Zimtstollen", "Zimttollen"), and an article that is met by none of them is not met.
 * A part of kind words only ("gelb" in "Paprika rot oder gelb") takes the other words of its neighbour ("Paprika gelb"): `bare` tells
 * such a word. The last text is always the last part, the words that stand behind all parts.
 */
export function splitTitleOr(title: string, bare: (word: string) => boolean = () => false): string[] {
  const parts = title
    .replace(ELIDED, "$1 oder ")
    .split(OR)
    .map((p) => p.trim());
  if (parts.length < 2 || parts.some((p) => !/\p{L}/u.test(p.replace(/-$/, "")))) return [];
  const words = (p: string): string[] => p.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const isBare = (p: string): boolean => words(p).every(bare);
  const donor = (n: number): string[] => {
    const at = [...parts.keys()].filter((i) => i !== n && !isBare(parts[i]) && !/-$/.test(parts[i]));
    const near = at.filter((i) => i < n).pop() ?? at[0];
    return near === undefined ? [] : words(parts[near]).filter((w) => !bare(w));
  };
  const out: string[] = [];
  parts.forEach((part, n) => {
    const stem = /^(.*?)(\p{L}+)-$/u.exec(part);
    if (stem) return void heads(stem[2], headWord(parts, n + 1)).forEach((h) => out.push(`${stem[1]}${stem[2]}${h}`));
    out.push(isBare(part) ? [...donor(n), part].join(" ") : part);
  });
  return out;
}
