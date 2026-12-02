// Brackets and comma parts of a list name apart from its main part (src/ingredientKey.ts), and the alternatives they offer. Pure.
import { ALTERNATIVE_WORDS, EXAMPLE_WORDS } from "./ingredientWords";

const marker = (list: string[]) =>
  new RegExp(
    `(?:^|\\s)(?:${list.map((w) => w.replace(/[.]/g, "\\.").replace(/ /g, "\\s*")).join("|")})(?=[\\s,:;]|$)`,
    "iu",
  );
const ALTERNATIVE = marker(ALTERNATIVE_WORDS);
const EXAMPLE = marker(EXAMPLE_WORDS);
const OR = /(?:^|\s)(?:oder|or)(?:\s|$)/iu;
/** A temperature ("ca. 37 °C", "35 Grad"): a note on the water, not a kind of it. */
const TEMPERATURE = /\d+(?:[.,]\d+)?\s*(?:°(?:\s*[CF]\b)?|(?:grad|degrees?)\b(?:\s*[CF]\b)?)/giu;

/**
 * Brackets and comma parts apart from the main part. A part that offers something else is not a kind: with "oder"/"or" (a
 * substitute) or an example marker ("z. B.", "e.g.", "statt") it is dropped; one with "ersatzweise", "alternativ", "wahlweise" is
 * left out of the identity too but returned in `alternatives`, as written, for the buy name.
 */
export function split(name: string): { main: string; tail: string; alternatives: string[] } {
  const segments: string[] = [];
  const written = /^(?:er|en|n|e|s)$/u;
  const noBrackets = name.replace(TEMPERATURE, " ").replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    // "Ei(er)" is a written plural, not a bracket with a kind.
    if (written.test(inner)) return "";
    segments.push(inner);
    return " ";
  });
  // A comma inside a number ("3,5 %") is not a comma tail; every other comma starts a part of its own.
  const i = noBrackets.search(/,(?!\d)/);
  // After a part that offers something else, the comma parts that follow belong to it: "Nudeln, z. B. Penne, Fusilli" has two examples.
  const kindAfter: ("or" | "example" | "alternative" | undefined)[] = [];
  let sticky: "or" | "example" | "alternative" | undefined;
  const commaParts = i >= 0 ? noBrackets.slice(i + 1).split(/,(?!\d)/) : [];
  for (const part of commaParts) {
    sticky = kindOf(part) ?? sticky;
    kindAfter.push(sticky);
  }
  const bracketKinds = segments.map(kindOf);
  segments.push(...commaParts);
  const kinds = [...bracketKinds, ...kindAfter];
  const alternatives = segments.filter((_s, n) => kinds[n] === "alternative").map((s) => s.trim());
  return {
    main: i >= 0 ? noBrackets.slice(0, i) : noBrackets,
    tail: segments.filter((_s, n) => !kinds[n]).join(" "),
    alternatives,
  };
}

/** What a part offers: a substitute ("oder"), an example ("z. B."), an alternative ("ersatzweise"), or nothing special. */
function kindOf(part: string): "or" | "example" | "alternative" | undefined {
  if (ALTERNATIVE.test(part)) return "alternative";
  if (EXAMPLE.test(part)) return "example";
  return OR.test(part) ? "or" : undefined;
}

/** The alternatives a text offers ("..., ersatzweise normale Walnusskerne", "(wahlweise Pinienkerne)"), as written with their marker. */
export const alternativesOf = (text: string): string[] => split(text).alternatives;

/** An alternative without its marker word: "ersatzweise normale Walnusskerne" → "normale Walnusskerne". */
export const withoutMarker = (alternative: string): string =>
  alternative
    .replace(new RegExp(ALTERNATIVE.source, "iu"), " ")
    .replace(/^[\s,:;]+/u, "")
    .replace(/\s+/g, " ")
    .trim();

/** The name without its alternatives in brackets: "Walnusskerne (ersatzweise Pinienkerne)" → "Walnusskerne". */
export const withoutAlternatives = (name: string): string =>
  name.replace(/\s*\(([^)]*)\)/g, (m, inner: string) => (ALTERNATIVE.test(inner) ? "" : m));
