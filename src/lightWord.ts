// The "light" marker of a name (issue #363): "light" and "leicht" (with its endings) are one word, the token LIGHT_KEY, on the item side and on
// the product side, so "Light Frischkäse" meets "Leichter Frischkäse 200 g" as a real match. "leicht" counts only where it means reduced fat:
// not before "gesalzen", "geräuchert", "löslich" and the like, and not in a drink ("leichtes Mineralwasser" is about the carbonic acid).
// Pure, tested in tests/lightWord.test.ts.

/** The one key of every light marker. */
export const LIGHT_KEY = "light";

const LIGHT = /^(?:light|leicht(?:e|er|es|en|em)?)$/;
/** Words after "leicht" that name another quality than reduced fat (folded: "gesalzen", "geräuchert", "löslich", "bekömmlich"). */
const NOT_FAT = /^(?:gesalz|gerauch|loslich|perl|prickel|scharf|gewurz|gezuck|gebrat|gerost|cross|bekomm|verdau|suss)/;
/** A drink: "leicht" there is a grade of the carbonic acid. */
const DRINK = /(?:^wasser|wasser$|sprudel|getrank|schorle|limonade)/;

/** Which of the folded words (or keys, endings cut) are a light marker; "light" always is, "leicht" only as a fat marker. */
export function lightAt(words: readonly string[]): boolean[] {
  const drink = words.some((w) => DRINK.test(w));
  return words.map((w, i) => LIGHT.test(w) && (w === "light" || (!drink && !NOT_FAT.test(words[i + 1] ?? ""))));
}
