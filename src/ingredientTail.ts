// Brackets and comma parts of a list name apart from its main part (src/ingredientKey.ts), and the alternatives they offer. Pure.
import { ALTERNATIVE_WORDS, EXAMPLE_WORDS } from "./ingredientWords";

const marker = (list: string[]) =>
  new RegExp(
    `(?:^|\\s)(?:${list.map((w) => w.replace(/[.]/g, "\\.").replace(/ /g, "\\s*")).join("|")})(?=\\s|$)`,
    "iu",
  );
const ALTERNATIVE = marker(ALTERNATIVE_WORDS);
const EXAMPLE = marker(EXAMPLE_WORDS);
const OR = /(?:^|\s)(?:oder|or)(?:\s|$)/iu;

/**
 * Brackets and comma parts apart from the main part. A part that offers something else is not a kind: with "oder"/"or" (a
 * substitute) or an example marker ("z. B.", "e.g.", "statt") it is dropped; one with "ersatzweise", "alternativ", "wahlweise" is
 * left out of the identity too but returned in `alternatives`, as written, for the buy name.
 */
export function split(name: string): { main: string; tail: string; alternatives: string[] } {
  const segments: string[] = [];
  const written = /^(?:er|en|n|e|s)$/u;
  const noBrackets = name.replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    // "Ei(er)" is a written plural, not a bracket with a kind.
    if (written.test(inner)) return "";
    segments.push(inner);
    return " ";
  });
  // A comma inside a number ("3,5 %") is not a comma tail; every other comma starts a part of its own.
  const i = noBrackets.search(/,(?!\d)/);
  if (i >= 0) segments.push(...noBrackets.slice(i + 1).split(/,(?!\d)/));
  const alternatives = segments.filter((s) => ALTERNATIVE.test(s)).map((s) => s.trim());
  return {
    main: i >= 0 ? noBrackets.slice(0, i) : noBrackets,
    tail: segments.filter((s) => !OR.test(s) && !EXAMPLE.test(s) && !ALTERNATIVE.test(s)).join(" "),
    alternatives,
  };
}

/** The alternatives a text offers ("..., ersatzweise normale Walnusskerne", "(wahlweise Pinienkerne)"), as written with their marker. */
export const alternativesOf = (text: string): string[] => split(text).alternatives;

/** An alternative without its marker word: "ersatzweise normale Walnusskerne" → "normale Walnusskerne". */
export const withoutMarker = (alternative: string): string =>
  alternative.replace(new RegExp(ALTERNATIVE.source, "iu"), " ").replace(/\s+/g, " ").trim();

/** The name without its alternatives in brackets: "Walnusskerne (ersatzweise Pinienkerne)" → "Walnusskerne". */
export const withoutAlternatives = (name: string): string =>
  name.replace(/\s*\(([^)]*)\)/g, (m, inner: string) => (ALTERNATIVE.test(inner) ? "" : m));
