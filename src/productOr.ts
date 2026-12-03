// A retailer title with "oder" ("Pfirsiche oder Birnen", "Zimt- oder Rumstollen") offers several products: each part is judged on its own
// (src/productMatch.ts). Pure; tested in tests/productOr.test.ts.

import { completeStem, MIN_STEM } from "./stemHeads";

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
  // "<Produkt> Apfel oder Banane": a one-word part behind a longer one is a variant of the product the first part names, not a bare fruit.
  // The first word of the longer part leads it when that is a noun (capital, no adjective ending), never "Rote" in "Rote Linsen oder Kichererbsen".
  const leadOf = (n: number): string[] => {
    const before = n > 0 && !/-$/.test(parts[n - 1]) ? words(parts[n - 1]) : [];
    const one = words(parts[n]).length === 1;
    return one &&
      before.length > 1 &&
      /^\p{Lu}\p{L}*[^e\P{L}]$/u.test(before[0]) &&
      !bare(before[0]) &&
      !/(er|es|en|em)$/iu.test(before[0])
      ? [before[0]]
      : [];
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
