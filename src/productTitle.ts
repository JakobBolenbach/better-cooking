// Reading a retailer title for the product match (src/productMatch.ts): the numbers it must repeat, the title without its brand and
// the size in it. Pure; tested through tests/productMatch.test.ts.
import { flourTypes } from "./flourType";
import { CAPS_KEEP } from "./productMatchWords";
import { canon } from "./productGuards";
import { foldName } from "./shopPrices";

export const PERCENT = /(\d+(?:[.,]\d+)?)\s*%/giu;
/** Type and percent numbers of a text ("Type 405" t405, "3,5 %" p3.5), the ones a title must repeat. */
export function numbersOf(text: string): string[] {
  return [...flourTypes(text), ...[...text.matchAll(PERCENT)].map((m) => `p${m[1].replace(",", ".")}`)];
}

/** The title without its brand: the brand's words, else leading ALL-CAPS words ("PENNY Zwiebeln"; TK, BIO and XXL stay). */
export function withoutBrand(title: string, brand?: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const own = foldName(brand ?? "")
    .split(" ")
    .filter(Boolean);
  if (own.length) {
    const folded = words.map((w) => foldName(w));
    for (let i = 0; i + own.length <= words.length; i++)
      if (own.every((b, n) => folded[i + n] === b))
        return [...words.slice(0, i), ...words.slice(i + own.length)].join(" ");
    return title;
  }
  const caps = (w: string) => /^\p{Lu}{2,}$/u.test(w) && !CAPS_KEEP.includes(w);
  let n = 0;
  while (n < words.length && caps(words[n])) n++;
  return n > 0 && n < words.length ? words.slice(n).join(" ") : title;
}

/** A size in the title ("2 kg", "500 g", "0,75 l") in the Amount syntax; undefined when there is none. */
export function titleAmount(title: string): string | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)(?![\p{L}])/iu.exec(title);
  return m ? `${m[1]} ${m[2]}` : undefined;
}

/** Every word of one text (the title without its brand, or one part of an offer with "oder") in key form: the words a veto of the alias is checked against, each text on its own. */
export const rawKeysOf = (text: string): string[] => [
  ...new Set(
    text
      .split(/[^\p{L}]+/u)
      .filter(Boolean)
      .map((w) => canon(w.toLowerCase())),
  ),
];
