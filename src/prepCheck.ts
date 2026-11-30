// Does a recipe have a preparation at all? A caption that lists the ingredients and says "preheat the oven" has steps
// on paper, but the actual preparation is not in the text (#220). A recipe whose steps only set the oven, prepare the
// tin or serve counts as having none. The rule is an allowlist per clause: a sentence is only peripheral if EVERY
// clause of it (split at commas, "and"/"und", "then"/"dann" with `clausesOf` of src/stepTitle.ts) is a whole oven,
// tin or serving clause; any other clause (a cooking verb, a food word, a time) is preparation. So unknown text,
// other languages and short real steps ("Mix everything, bake 20 minutes.") always count as complete.
// Pure functions without Obsidian, tested in tests/prepCheck.test.ts.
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
const TEMPERATURE = /^\d[\d.,\-–]*(?:[°º][cf]?|[cf])?$|^[°º][cf]?$/u;
const OVEN_KEYS = set("fan gas umluft heißluft heissluft ober unterhitze oberunterhitze convection");

const TIN_VERBS = set(
  "grease line butter oil flour einfetten fetten ausfetten auslegen auskleiden bemehlen fette lege bestreiche aus ein",
);
const TIN_THINGS = set(
  "tray sheet tin pan dish mould mold trays tins backblech blech form backform kastenform springform auflaufform muffinform kuchenform",
);
const TIN_FILL = set(
  [
    "a an the your some little bit of with using and or mit und das die den dem der ein eine einer etwas dein",
    "baking loaf cake muffin springform round square large small deep shallow nonstick non-stick lined greased",
    "parchment greaseproof wax foil paper spray cooking butter oil flour silicone mat liner",
    "backpapier butter fett mehl pergamentpapier dauerbackfolie backmatte alufolie und cm inch in ø",
  ].join(" "),
);

const SERVE_START = set(
  "serve garnish decorate plate enjoy serviere servier garniere dekoriere genieße genießt richte richt",
);
const SERVE_END = set("servieren anrichten garnieren dekorieren genießen");
const CONNECTORS = set(
  "then and now first finally lastly afterwards dann danach zuerst und jetzt anschließend zum schluss am ende",
);

/** The words of a clause: lower case, without punctuation, emoji and symbols. */
function tokens(clause: string): string[] {
  return clause
    .toLowerCase()
    .split(/[\s/()]+/u)
    .map((w) => w.replace(/^[^\p{L}\p{N}°º]+|[.,;:!?…-]+$/gu, ""))
    .filter((w) => /[\p{L}\p{N}°º]/u.test(w));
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

/** "Line a baking tray with parchment", "Die Form einfetten": a tin and a verb for it, nothing that goes into it. */
const tinClause = (w: string[]) =>
  allIn(w, TIN_VERBS, TIN_THINGS, TIN_FILL) && hasAny(w, TIN_THINGS) && hasAny(w, TIN_VERBS);

/** "Serve with rice", "Mit Reis servieren", "Lasst es euch schmecken", "Enjoy!". */
function serveClause(w: string[]): boolean {
  if (SERVE_START.has(w[0]) || SERVE_END.has(w.at(-1) ?? "")) return true;
  const text = w.join(" ");
  return /^(?:guten appetit|bon app[eé]tit|mahlzeit|lasst es euch schmecken|lass es dir schmecken|dig in)$/u.test(text);
}

const peripheralClause = (clause: string): boolean => {
  const w = tokens(clause);
  while (w.length && CONNECTORS.has(w[0])) w.shift();
  return w.length === 0 || ovenClause(w) || tinClause(w) || serveClause(w);
};

/** The clauses of a step text: sentences, then commas, "and"/"und", "then"/"dann" and the like. */
function clauses(text: string): string[] {
  const t = text
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^(?:step|schritt)\s*\d+\s*[:.)-]*\s*/iu, "")
    .replace(/^\d+\s*[.):]\s+/u, "")
    .replace(/(^|[^\p{L}])(ca|approx|etc)\./giu, "$1$2");
  return t
    .split(/[.!?;\n]+(?=\s|$)/u)
    .flatMap((s) => clausesOf(s).map((c) => c.text))
    .flatMap((c) => c.split(/\s+(?:then|dann|danach|anschließend|afterwards)\s+/iu));
}

/** A step only sets the oven, prepares the tin or serves: every clause of it is one of those; an empty text is not. */
function peripheralStep(text: string): boolean {
  const parts = clauses(text).filter((c) => tokens(c).length);
  return parts.length > 0 && parts.every(peripheralClause);
}

/**
 * True if the recipe has steps but all of them only set the oven, prepare the tin or serve: the preparation is
 * missing (#220). False for a recipe with no steps (another case) and for any step with real preparation.
 */
export function onlyPeripheralSteps(steps: { text: string }[]): boolean {
  const filled = steps.filter((s) => /\p{L}/u.test(s.text));
  return filled.length > 0 && filled.every((s) => peripheralStep(s.text));
}

/** The one question of completeness for the steps: some text, and more than oven, tin and serving lines. */
export const hasPreparation = (steps: { text: string }[]) =>
  steps.some((s) => /\p{L}/u.test(s.text)) && !onlyPeripheralSteps(steps);
