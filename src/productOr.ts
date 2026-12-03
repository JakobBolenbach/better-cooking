// A retailer title with "oder" ("Pfirsiche oder Birnen", "Zimt- oder Rumstollen") offers several products: each part is judged on its own
// (src/productMatch.ts). Pure; tested through tests/productMatch.test.ts.

const OR = /\s+oder\s+/iu;
/** A word needs this many letters before the cut and after it for a split into stem and head. */
const MIN_STEM = 3;
const MIN_HEAD = 4;

/**
 * The texts a title with "oder" offers, one per part; `[]` for a title without "oder" (or one that would give a part without words).
 * An elided stem ("Zimt-" in "Zimt- oder Rumstollen") is completed with the head of the next part's first word. Where the head starts is
 * not known, so each cut gives a text ("Zimtstollen", "Zimttollen", ...); only the right one is a word, the others meet no item.
 */
export function splitTitleOr(title: string): string[] {
  const parts = title.split(OR).map((p) => p.trim());
  if (parts.length < 2 || parts.some((p) => !/\p{L}/u.test(p.replace(/-$/, "")))) return [];
  const out: string[] = [];
  parts.forEach((part, n) => {
    const stem = /^(.*?)(\p{L}+)-$/u.exec(part);
    if (!stem) return void out.push(part);
    const next = (parts[n + 1] ?? "").split(/\s+/)[0] ?? "";
    const word = next.slice(next.lastIndexOf("-") + 1);
    for (let at = MIN_STEM; at + MIN_HEAD <= word.length; at++) out.push(`${stem[1]}${stem[2]}${word.slice(at)}`);
  });
  return out;
}
