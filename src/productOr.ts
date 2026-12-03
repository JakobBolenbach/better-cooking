// A retailer title with "oder" ("Pfirsiche oder Birnen", "Zimt- oder Rumstollen") offers several products: each part is judged on its own
// (src/productMatch.ts). Pure; tested in tests/productOr.test.ts.

import { MARKETING_WORDS, NEUTRAL_WORDS } from "./productMatchWords";
import { completeStem, MIN_STEM } from "./stemHeads";

/** Words that do not name the product of a part: marketing and neutral words. */
const SKIP = new Set([...MARKETING_WORDS, ...NEUTRAL_WORDS].map((w) => w.toLowerCase()));

/** The words that join the parts of a list in recipe texts (src/stepFilter.ts); a retailer title is split at "oder" only. */
export const LIST_SEPARATORS = "oder|und|bzw\\.?|sowie";

const OR = /\s+oder\s+/iu;
/**
 * "Zimt-, Mohn- oder Rumstollen", "Zimt-/Rumstollen oder Mohnstollen": inside a title with "oder" the comma and the slash after an elided stem
 * read as "oder". "und" does not ("Rinder- und Schweinehackfleisch" is one mixed product), and a title without "oder" is not split at all.
 */
const ELIDED = new RegExp(`(\\p{L}{${MIN_STEM},}-)\\s*[,/]\\s*(?=\\p{L})`, "giu");

/** The first word of the first part from `from` on that is no elided stem itself, without its own elided beginning ("Rum-Zimtstollen" gives "Zimtstollen"). */
function headWord(parts: string[], from: number): string {
  const next = parts.slice(from).find((p) => !/-$/.test(p)) ?? "";
  const first = next.split(/\s+/)[0] ?? "";
  return first.slice(first.lastIndexOf("-") + 1);
}

/**
 * The texts a title with "oder" offers, one per part; `[]` for a title without "oder", or one that would give a part
 * without words. An elided stem ("Zimt-") is completed with the head of the next part's first word (src/stemHeads.ts finds the cut); where it is not certain the stem gives no text ("Zimt" is no article of "Zimt- oder Rumstollen" either way).
 * A part of kind words only ("gelb" in "Paprika rot oder gelb") takes the other words of its neighbour ("Paprika gelb"): `bare` tells
 * such a word. The last text is always the last part, the words that stand behind all parts.
 */
export function splitTitleOr(title: string, bare: (word: string) => boolean = () => false): string[] {
  const parts = (OR.test(title) ? title.replace(ELIDED, "$1 oder ") : title).split(OR).map((p) => p.trim());
  if (parts.length < 2 || parts.some((p) => !/\p{L}/u.test(p.replace(/-$/, "")))) return [];
  const words = (p: string): string[] => p.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const isBare = (p: string): boolean => words(p).every(bare);
  const donor = (n: number): string[] => {
    const at = [...parts.keys()].filter((i) => i !== n && !isBare(parts[i]) && !/-$/.test(parts[i]));
    const near = at.filter((i) => i < n).pop() ?? at[0];
    return near === undefined ? [] : words(parts[near]).filter((w) => !bare(w));
  };
  // "<Produkt> Apfel oder Banane": a one-word part (a size or number beside it does not count) behind a longer one is a variant of the
  // product the first longer part names, not a bare fruit. That part's first word that is no marketing, neutral or kind word and starts
  // with a capital leads it ("Bio Fruchtquark Apfel" gives "Fruchtquark"); it needs one more such word to lead.
  const content = (p: string): string[] =>
    words(p).filter((w) => !/^\d|^(?:g|kg|mg|ml|cl|l|stk|st|x)$/iu.test(w) && !SKIP.has(w.toLowerCase()));
  /** The word and its stem without a case ending: "Rote" is the kind word "rot" inflected, "Frischkäse" no kind word. */
  const inflected = (w: string): string[] => [
    w,
    ...["e", "en", "er", "es", "em"].filter((e) => w.toLowerCase().endsWith(e)).map((e) => w.slice(0, -e.length)),
  ];
  const leadOf = (n: number): string[] => {
    if (content(parts[n]).length !== 1) return [];
    const from = parts.slice(0, n).findIndex((p) => !/-$|[,;/]/.test(p) && content(p).length > 1);
    const head = from < 0 ? undefined : content(parts[from]).find(() => true);
    return head && /^\p{Lu}/u.test(head) && !inflected(head).some(bare) ? [head] : [];
  };
  const out: string[] = [];
  parts.forEach((part, n) => {
    const stem = /^(.*?)(\p{L}+)-$/u.exec(part);
    if (stem) {
      const done = completeStem(stem[2], headWord(parts, n + 1));
      return void (done && out.push(`${stem[1]}${done}`));
    }
    out.push(isBare(part) ? [...donor(n), part].join(" ") : [...leadOf(n), part].join(" "));
  });
  return out;
}
