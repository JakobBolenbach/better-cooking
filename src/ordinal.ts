// The ordinal number of a count as a text: "3." in German, "3rd" in English (st, nd, rd, th, with 11 to 13 always th). Pure. Tested in tests/ordinal.test.ts.
import type { Lang } from "./i18n";

export function ordinal(n: number, lang: Lang): string {
  if (lang === "de") return `${n}.`;
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10;
  return `${n}${["th", "st", "nd", "rd"][tail] ?? "th"}`;
}
