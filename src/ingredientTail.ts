// Brackets and comma parts of a list name apart from its main part (src/ingredientKey.ts), and the alternatives they offer. Pure.
import {
  ADVERB_WORDS,
  ALTERNATIVE_WORDS,
  EXAMPLE_WORDS,
  KITCHEN_WORDS,
  NOISE_WORDS,
  foldedSet,
  inSetOrDeclined,
  normalize,
} from "./ingredientWords";
import { closerForm } from "./compoundSorts";
import {
  SOURCE_MARKER,
  carriesKind,
  isRejection,
  keptKindsOf,
  withoutNotes,
  withoutPlaceNote,
} from "./ingredientNotes";

const markerWords = (list: string[]) =>
  `(?:${list.map((w) => w.replace(/[.]/g, "\\.").replace(/ /g, "\\s*")).join("|")})(?=[\\s,:;]|$)`;
const marker = (list: string[]) => new RegExp(`(?:^|\\s)${markerWords(list)}`, "iu");
const ALTERNATIVE = marker(ALTERNATIVE_WORDS);
const EXAMPLE = marker(EXAMPLE_WORDS);
const OR = /(?:^|\s)(?:oder|or)(?:\s|$)/iu;

/** Words that are only preparation or filler: a part of them after an alternative is no alternative either. */
const PREPARATION = foldedSet(...KITCHEN_WORDS, ...NOISE_WORDS, ...ADVERB_WORDS, "und", "and");

const wordsOfPart = (part: string): string[] => normalize(part).match(/[\p{L}]+/gu) ?? [];
const inWords = inSetOrDeclined;
const onlyPreparation = (part: string): boolean => {
  const ws = wordsOfPart(part);
  return ws.length > 0 && ws.every((w) => inWords(PREPARATION, w));
};

/** A temperature ("ca. 37 °C", "35 Grad"): a note on the water, not a kind of it. */
const TEMPERATURE = /\d+(?:[.,]\d+)?\s*(?:°(?:\s*[CF]\b)?|(?:grad|degrees?)\b(?:\s*[CF]\b)?)/giu;

/**
 * Brackets and comma parts apart from the main part. A part that offers something else is not a kind: with "oder"/"or" (a
 * substitute) or an example marker ("z. B.", "e.g.", "statt") it is dropped; one with "ersatzweise", "alternativ", "wahlweise" is
 * left out of the identity too but returned in `alternatives`, as written, for the buy name.
 */
export function split(name: string): { main: string; tail: string; alternatives: string[] } {
  const segments: string[] = [];
  const dropped: string[] = [];
  const written = /^(?:er|en|n|e|s)$/u;
  let noBrackets = withoutPlaceNote(name)
    .replace(TEMPERATURE, " ")
    .replace(/\(([^)]*)\)/g, (_m, inner: string) => {
      // "Ei(er)" is a written plural, not a bracket with a kind.
      if (written.test(inner)) return "";
      const kept = withoutNotes(inner, dropped);
      if (kept) segments.push(kept);
      return " ";
    });
  // "Walnusskerne ersatzweise Haselnusskerne" works like "Walnusskerne, ersatzweise Haselnusskerne": the marker word starts a part of its own.
  // A joining word before the marker goes with it ("Butter oder alternativ Margarine" is "Butter, alternativ Margarine").
  noBrackets = noBrackets.replace(
    new RegExp(`([^,;\\s])\\s+(?:(?:oder|und|bzw\\.?|or|and)\\s+)?(?=${markerWords(ALTERNATIVE_WORDS)})`, "giu"),
    "$1, ",
  );
  // A comma inside a number ("3,5 %") is not a comma tail; every other comma starts a part of its own.
  const i = noBrackets.search(/,(?!\d)/);
  // After a part that offers something else, the comma parts that follow belong to it: "Nudeln, z. B. Penne, Fusilli" has two examples.
  // Not those that name a kind ("Nudeln, z. B. Penne, Vollkorn" are wholemeal noodles), and preparation after an alternative is dropped.
  const kindAfter: ("or" | "example" | "alternative" | undefined)[] = [];
  let sticky: "or" | "example" | "alternative" | undefined;
  let previousKind = false;
  const mainPart = i >= 0 ? noBrackets.slice(0, i) : noBrackets;
  const commaParts =
    i >= 0
      ? noBrackets
          .slice(i + 1)
          .split(/,(?!\d)/)
          .map((part) => refiningSources(withoutNotes(part, dropped), mainPart))
          .filter(Boolean)
      : [];
  for (const part of commaParts) {
    const own = kindOf(part);
    if (own) sticky = own;
    // A kind after an example that was a kind itself is one more example ("Paprika, z. B. rot, gelb": colour after colour).
    else if (sticky && carriesKind(part) && !(sticky === "example" && previousKind)) sticky = undefined;
    previousKind = carriesKind(part);
    kindAfter.push(own ?? (sticky === "alternative" && onlyPreparation(part) ? "example" : sticky));
  }
  const bracketParts = segments.map((seg) => refiningSources(seg, mainPart)).filter(Boolean);
  segments.length = 0;
  segments.push(...bracketParts);
  const bracketKinds = segments.map(kindOf);
  segments.push(...commaParts);
  const kinds = [...bracketKinds, ...kindAfter];
  // A kind that only a dropped note recommends ("festkochende sind besser") stays, when no part of the whole name (brackets and
  // comma parts together) names a kind; judged on the whole name, so "Erbsen, frisch, TK ist auch ok" never mixes TK and fresh.
  const recommended = keptKindsOf(dropped);
  if (recommended && !carriesKind(mainPart) && !segments.some((seg, n) => !kinds[n] && carriesKind(seg))) {
    segments.push(recommended);
    kinds.push(undefined);
  }
  const alternatives = segments.flatMap((s, n) => (kinds[n] === "alternative" ? alternativePieces(s) : []));
  return {
    main: mainPart,
    tail: segments.filter((_s, n) => !kinds[n]).join(" "),
    alternatives,
  };
}

/**
 * A product the source names stays only when it is a closer form of the main name that the matcher takes as the same thing
 * (`closerForm`: "Essig" and "Himbeeressig", not "Zucker" and "Puderzucker"). One that replaces the written product ("Dinkelmehl" with "Weizenmehl") or is no product is dropped, so it is never
 * searched before the written name and never travels with the name when lines are merged.
 */
function refiningSources(part: string, main: string): string {
  const head =
    (main.match(/[\p{L}]+/gu) ?? [])
      .filter((w) => !/^(?:type|typ)$/iu.test(w))
      .pop()
      ?.toLowerCase() ?? "";
  const refines = (product: string): boolean => head.length >= 2 && closerForm(head, product);
  return part
    .split(/\s*,(?!\d)\s*/)
    .filter((p) => !SOURCE_PART.test(p) || refines(p.replace(SOURCE_PART, "").trim()))
    .join(", ");
}
const SOURCE_PART = new RegExp(`^${SOURCE_MARKER}\\s+`, "iu");

/** The alternatives one part names, each with its marker: "(ersatzweise X; wahlweise Y)" has two; a piece without a marker is preparation or a note. */
const alternativePieces = (part: string): string[] =>
  part
    .split(new RegExp(`\\s*;\\s*|\\s*,\\s*(?=${markerWords([...ALTERNATIVE_WORDS, ...EXAMPLE_WORDS])})`, "iu"))
    .filter((p) => ALTERNATIVE.test(p))
    .map((p) => p.trim());

/** What a part offers: a substitute ("oder"), an example ("z. B."), an alternative ("ersatzweise"), or nothing special. */
function kindOf(part: string): "or" | "example" | "alternative" | undefined {
  if (ALTERNATIVE.test(part)) return "alternative";
  if (EXAMPLE.test(part)) return "example";
  // A clause that rejects a kind ("keine TK oder Dosenware") is no alternative: its words stay, so the name is its own identity.
  return OR.test(part) && !isRejection(part) ? "or" : undefined;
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
