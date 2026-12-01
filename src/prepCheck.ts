// Does a recipe have a preparation at all? A caption that lists the ingredients and says "preheat the oven" has steps
// on paper, but the actual preparation is not in the text (#220). A recipe whose steps only set the oven, prepare the
// tin or serve counts as having none. The rule is an allowlist per clause: a sentence is only peripheral if EVERY
// clause of it (split at commas, "and"/"und", "then"/"dann" with `clausesOf` of src/stepTitle.ts) is a whole oven,
// tin or serving clause; any other clause (a cooking verb, a food word, a time) is preparation. So unknown text,
// other languages and short real steps ("Mix everything, bake 20 minutes.") always count as complete. A clause that
// names an ingredient of the recipe is preparation too, and so is a serve clause with anything but a side dish.
// Pure functions without Obsidian, tested in tests/prepCheck.test.ts.
import { ingredientKey } from "./ingredientKey";
import { ingredientName } from "./quantities";
import { clausesOf } from "./stepTitle";

const set = (s: string) => new Set(s.split(" "));

/** Words that may stand in a clause that sets the oven, besides a key word below. */
const OVEN_WORDS = set(
  "oven grill broiler backofen ofen backrohr heißluftfritteuse heissluftfritteuse airfryer fritteuse herd",
);
const OVEN_VERBS = set(
  "preheat pre-heat heat set turn switch on vorheizen vorheize heize heizen aufheizen einstellen stellen schalte einschalten anschalten vor ein",
);
const OVEN_FILL = set(
  [
    "the your den dem das der die euren deinen to at in auf bei about ca etwa approx circa degrees degree grad celsius fahrenheit",
    "fan gas mark umluft heißluft heissluft ober unterhitze oberunterhitze convection top bottom and und c f lower higher on",
  ].join(" "),
);
const SIZE = /^\d[\d.,]*(?:x\d[\d.,]*)?(?:cm|mm|in|inch|g|kg|ml|l|oz|"|″)?$/u;
const TEMPERATURE = /^\d[\d.,\-–]*(?:[°º][cf]?|[cf])?$|^[°º][cf]?$/u;
const OVEN_KEYS = set("fan gas umluft heißluft heissluft ober unterhitze oberunterhitze convection");

const TIN_VERBS = set(
  "grease line butter oil flour einfetten fetten ausfetten auslegen auskleiden bemehlen belegen fette lege bestreiche aus ein",
);
const TIN_THINGS = set(
  "tray sheet tin pan dish mould mold trays tins backblech blech form backform kastenform springform auflaufform muffinform kuchenform",
);
const TIN_FILL = set(
  [
    "a an the your some little bit of with using and or mit und das die den dem der ein eine einer etwas dein",
    "baking loaf cake muffin springform round square large small deep shallow nonstick non-stick lined greased",
    "parchment greaseproof wax foil paper spray cooking silicone mat liner x cm mm inch in ø kg ml oz quart qt",
    "backpapier fett mehl pergamentpapier dauerbackfolie backmatte alufolie",
  ].join(" "),
);

const SERVE_VERBS = set(
  [
    "serve serves served garnish decorate plate enjoy serviere servier servieren serviert garniere garnieren dekoriere",
    "dekorieren genieße genießt genießen richte richten anrichten anrichte angerichtet",
  ].join(" "),
);
/** What a serve clause may say besides the verb; "alles"/"everything" are left out on purpose: plating the whole dish. */
const SERVE_FILL = set(
  [
    "warm hot cold chilled sofort direkt immediately right away straight heiß kalt gut gekühlt frisch fresh and und then dann",
    "the a an it them es sie den die das dem zum zur an up gern gerne",
  ].join(" "),
);
/** The side dish after "with"/"mit": up to three words, none that places or mixes something. */
const SIDE_LEAD = set("with mit dazu alongside");
const SIDE_STOP = set("over on in into onto under auf über unter aus from between einem einer einen im mixed gemischt");
/** What a dish is plated on ("Auf Tellern anrichten"): the place alone says nothing about the preparation. */
const PLATES = set(
  "plate plates platter board bowl bowls teller tellern platte platten brett schale schalen gläsern gläser glas",
);
const PLATE_LEAD = set("auf in on onto from vom");
const GREETING =
  /^(?:guten appetit|bon app[eé]tit|mahlzeit|lasst es euch schmecken|lass es dir schmecken|dig in|enjoy)$/u;
/** "Den Rest seht ihr im Video", "full recipe in the video": a pointer to where the preparation is, not preparation. */
const VIDEO = set("video reel bio clip beitrag");
const POINTER = set(
  "rest rezept zubereitung recipe steps instructions method schritte full ganze ganzes vollständig weitere details see watch siehe seht schaut schau ansehen",
);

const CONNECTORS = set("then and now first finally lastly afterwards dann danach zuerst und jetzt anschließend");
const CONNECTOR_PHRASES = [
  ["zum", "schluss"],
  ["am", "ende"],
  ["at", "the", "end"],
];

/** The words of a clause: lower case, without punctuation, emoji and symbols. */
function tokens(clause: string): string[] {
  return clause
    .toLowerCase()
    .replace(/air[\s-]+fryer/gu, "airfryer")
    .split(/[\s/()]+/u)
    .map((w) => w.replace(/^[^\p{L}\p{N}°º]+|[.,;:!?…-]+$/gu, ""))
    .filter((w) => /[\p{L}\p{N}°º]/u.test(w));
}

/** Without leading connecting words and phrases ("then", "zum Schluss"). */
function trimmed(w: string[]): string[] {
  let out = w;
  for (let again = true; again;) {
    again = false;
    const phrase = CONNECTOR_PHRASES.find((p) => p.every((x, i) => out[i] === x));
    if (phrase) [out, again] = [out.slice(phrase.length), true];
    else if (out.length && CONNECTORS.has(out[0])) [out, again] = [out.slice(1), true];
  }
  return out;
}

const isNumber = (w: string) => TEMPERATURE.test(w);
const allIn = (words: string[], ...sets: Set<string>[]) =>
  words.every((w) => isNumber(w) || sets.some((s) => s.has(w)));
const hasAny = (words: string[], s: Set<string>) => words.some((w) => s.has(w));

/** "Preheat the oven to 180 °C", "Heize den Ofen auf 180 Grad vor", "Oven 200 °C", "fan 160 °C". */
function ovenClause(w: string[]): boolean {
  if (!allIn(w, OVEN_WORDS, OVEN_VERBS, OVEN_FILL)) return false;
  return hasAny(w, OVEN_WORDS) || hasAny(w, OVEN_KEYS) || w.includes("preheat") || w.includes("vorheizen");
}

const tinWords = (w: string[]) =>
  w.every((x) => SIZE.test(x) || [TIN_VERBS, TIN_THINGS, TIN_FILL].some((s) => s.has(x)));

/** "Line a baking tray with parchment", "Die Form einfetten": a tin and a verb for it, nothing that goes into it. */
const tinClause = (w: string[]) => tinWords(w) && hasAny(w, TIN_THINGS) && hasAny(w, TIN_VERBS);

/** "Form fetten und bemehlen": the second clause has no tin word of its own. */
const tinVerbs = (w: string[]) => tinWords(w) && hasAny(w, TIN_VERBS);

/** "Serve warm", "Mit Reis servieren", "Auf Tellern anrichten", "Lasst es euch schmecken": a verb, fillers, a plate, a side dish. */
function serveClause(w: string[]): boolean {
  if (GREETING.test(w.join(" "))) return true;
  const main: string[] = [];
  const side: string[] = [];
  let verbs = 0;
  let inSide = false;
  for (const x of w) {
    if (SIDE_LEAD.has(x)) inSide = true;
    else if (SERVE_VERBS.has(x)) [verbs, inSide] = [verbs + 1, false];
    else (inSide ? side : main).push(x);
  }
  const placed = main.every((x) => SERVE_FILL.has(x) || PLATE_LEAD.has(x) || PLATES.has(x));
  return verbs > 0 && placed && side.length <= 3 && !side.some((x) => SIDE_STOP.has(x) || isNumber(x));
}

/** "Den Rest seht ihr im Video", "full recipe in the video". */
const pointerClause = (w: string[]) => w.length <= 8 && hasAny(w, VIDEO) && hasAny(w, POINTER);

/** Keys of the ingredients' names (whole name and each word), without the words of the clauses above. */
function nameKeys(ingredients: string[]): Set<string> {
  const keys = new Set<string>();
  const vocab = [OVEN_WORDS, TIN_THINGS, TIN_VERBS, SERVE_VERBS, PLATES, VIDEO];
  for (const line of ingredients) {
    const name = ingredientName(line);
    for (const part of [name, ...tokens(name).filter((x) => x.length > 2 && !vocab.some((s) => s.has(x)))]) {
      const key = ingredientKey(part);
      if (key) keys.add(key);
    }
  }
  return keys;
}

const names = (w: string[], keys: Set<string>) => w.some((x) => /\p{L}{3}/u.test(x) && keys.has(ingredientKey(x)));

/** The clauses of a step text: sentences, then commas, "and"/"und", "then"/"dann" and the like; each as words. */
function sentences(text: string): string[][][] {
  const t = text
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^(?:step|schritt)\s*\d+\s*[:.)-]*\s*/iu, "")
    .replace(/^\d+\s*[.):]\s+/u, "")
    .replace(/(^|[^\p{L}])(ca|approx|etc)\./giu, "$1$2");
  return t
    .split(/[.!?;\n]+(?=\s|$)/u)
    .map((sentence) =>
      clausesOf(sentence)
        .flatMap((c) => c.text.split(/\s+(?:then|dann|danach|anschließend|afterwards)\s+/iu))
        .map((c) => trimmed(tokens(c))),
    )
    .map((cs) => cs.filter((w) => w.length))
    .filter((cs) => cs.length);
}

/** A sentence is peripheral if every clause is: no ingredient of the recipe, and an oven, tin, serve or pointer clause. */
function peripheralSentence(clauses: string[][], keys: Set<string>): boolean {
  const tin = clauses.some(tinClause);
  return clauses.every(
    (w) =>
      !names(w, keys) && (ovenClause(w) || tinClause(w) || (tin && tinVerbs(w)) || serveClause(w) || pointerClause(w)),
  );
}

const hasLetters = (s: { text: string }) => /\p{L}/u.test(s.text);

/** The steps that have text (a step of only an emoji or a number is none): the one definition of "has steps". */
export const filledSteps = <T extends { text: string }>(steps: T[]): T[] => steps.filter(hasLetters);

/**
 * True if the recipe has steps but all of them only set the oven, prepare the tin or serve: the preparation is
 * missing (#220). `ingredients` are the lines of the recipe: a clause that names one of them is preparation. False for
 * a recipe with no steps (another case) and for any step with real preparation.
 */
export function onlyPeripheralSteps(steps: { text: string }[], ingredients: string[] = []): boolean {
  const filled = filledSteps(steps);
  const keys = nameKeys(ingredients);
  return filled.length > 0 && filled.every((s) => sentences(s.text).every((c) => peripheralSentence(c, keys)));
}

/** The one question of completeness for the steps: some text, and more than oven, tin and serving lines. */
export const hasPreparation = (steps: { text: string }[], ingredients: string[] = []) =>
  filledSteps(steps).length > 0 && !onlyPeripheralSteps(steps, ingredients);
