// Buy it as the whole (issue #351, #238): a recipe names a part (the yolk, the juice of a lemon), the shelf sells the whole (eggs,
// lemons). The plan reads such a line as the whole in pieces; the list line and its identity stay as written (src/ingredientKey.ts),
// only `shopItemsFromList` (src/shopPlanItems.ts) uses this. Pure, tested in tests/buyAs.test.ts.
import { ingredientKey } from "./ingredientKey";

/** The result: the name to buy and how many pieces; `part` is set for the yolk or the white of an egg (they are merged per recipe). */
export interface BoughtAs {
  name: string;
  amount: number;
  part?: "yolk" | "white";
}

const YOLK = ingredientKey("Eigelb");
const WHITE = ingredientKey("Eiweiß");

/** No unit, or a unit that only says "piece". */
const piecesOnly = (unit: string | undefined): boolean => !unit || /^(?:stück|stk\.?|st\.?|pcs?|pieces?)$/iu.test(unit);

/** What may follow the name of a part without making it another thing: where it comes from, what it is for, the size of the egg. */
const HARMLESS_TAIL = /^(?:von|vom|zum|zur|für|from|for|größe|grösse|size)(?![\p{L}])/iu;

/** The name before the first comma or bracket; undefined when what follows says something else ("Eigelb, gekocht"). */
function headOf(name: string): string | undefined {
  const at = name.search(/[,(]/u);
  if (at < 0) return name.trim();
  return HARMLESS_TAIL.test(name.slice(at).replace(/^[\s,(]+/u, "")) ? name.slice(0, at).trim() : undefined;
}

/** The fruits, singular (the plural is the singular plus "n"; Grapefruit has no plural ending), German and English. */
const FRUITS = ["zitrone", "limette", "orange", "blutorange", "grapefruit", "pampelmuse", "mandarine", "clementine"];
const FRUIT_WORD = `(?:${FRUITS.map((f) => `${f}n?`).join("|")}|grapefruits|lemons?|limes?)`;
const PART_WORD = "(?:saft|abrieb|schale|schalen|zeste|zesten|juice|zest|peel)";
const FRUIT_ADJ =
  "(?:unbehandelten?|ungewachsten?|ungespritzten?|bio|großen?|kleinen?|reifen?|frischen?|organic|large|small|ripe)";
const WORK_ADJ =
  "(?:(?:abgeriebene[rn]?|geriebene[rn]?|fein|frisch|frische[rn]?|gepresste[rn]?|ausgepresste[rn]?)\\s+)*";

/** "Saft einer Zitrone", "Abrieb von 2 Limetten", "Saft und Abrieb von 1/2 Orange": the fruit and how many. */
const PHRASE = new RegExp(
  `^${WORK_ADJ}${PART_WORD}(?:\\s+(?:und|and)\\s+${PART_WORD})*\\s+(?:(?:von|vom|aus|of)\\s+)?` +
    `(?:(einer|einem|einen|eine|ein|a|an)\\s+|(\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?|½)\\s*)?(?:${FRUIT_ADJ}\\s+|bio-)*(${FRUIT_WORD})$`,
  "iu",
);
/** "Zitronenabrieb", "Orangenschale": the part and the fruit in one word. Juice is left out: a ready-made "Zitronensaft" is a product. */
const COMPOUND = new RegExp(
  `^${WORK_ADJ}(${FRUITS.map((f) => `${f}n?`).join("|")})(?:abrieb|schale|schalen|zeste|zesten)$`,
  "iu",
);

const count = (text: string): number => {
  const frac = /^(\d+)\s*\/\s*(\d+)$/u.exec(text);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return text === "½" ? 0.5 : Number(text.replace(",", "."));
};

/** The fruit as a name to buy: one is "Zitrone", more than one "Zitronen". */
function fruit(word: string, n: number): string {
  if (/^(?:lemons?|limes?|grapefruits?)$/iu.test(word)) return word.toLowerCase();
  const w = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  const base = /en$/u.test(w) ? w.slice(0, -1) : w;
  return n > 1 && base.endsWith("e") ? `${base}n` : base;
}

/**
 * The whole a line is bought as, or undefined when the line stays as it is: Eigelb, Eidotter, Eiweiß, Eiklar are "Eier" (1 per piece),
 * "Saft/Abrieb/Schale (von|einer) X" and "Zitronenabrieb" are the fruit in pieces. A unit other than pieces ("200 ml Zitronensaft",
 * "1 EL Zitronenschale", "100 g Eiweiß") says what is bought: the ready-made product stays.
 */
export function boughtAs(item: { name: string; amount?: number; unit?: string }): BoughtAs | undefined {
  if (!piecesOnly(item.unit)) return undefined;
  const head = headOf(item.name);
  if (!head) return undefined;
  const amount = item.amount;
  const key = ingredientKey(head);
  if (key && (key === YOLK || key === WHITE))
    return { name: "Eier", amount: amount ?? 1, part: key === YOLK ? "yolk" : "white" };
  const phrase = PHRASE.exec(head);
  if (phrase) {
    const inName = phrase[1] ? 1 : phrase[2] ? count(phrase[2]) : undefined;
    if (inName !== undefined && amount !== undefined) return undefined;
    const n = inName ?? amount ?? 1;
    return n > 0 ? { name: fruit(phrase[3], n), amount: n } : undefined;
  }
  const compound = COMPOUND.exec(head);
  return compound ? { name: fruit(compound[1], amount ?? 1), amount: amount ?? 1 } : undefined;
}

/** A yolk or white line as the plan has it: how many, and for which recipes. */
export interface EggPart {
  part: "yolk" | "white";
  amount: number;
  recipes: readonly string[];
}

/**
 * The eggs that yolks and whites need together. A yolk and a white of the same recipe are one egg ("2 Eigelb" and "2 Eiweiß" of a
 * cake are 2 eggs, not 4); parts of different recipes are separate eggs. The list does not keep the amount per recipe, so lines that
 * share a recipe are taken as the same eggs as far as both reach (the smaller amount is the shared one).
 */
export function eggsNeeded(parts: readonly EggPart[]): number {
  const left = parts.map((p) => p.amount);
  const of = (kind: EggPart["part"]): number[] => parts.flatMap((p, i) => (p.part === kind ? [i] : []));
  let shared = 0;
  for (const y of of("yolk"))
    for (const w of of("white")) {
      if (!parts[y].recipes.some((r) => parts[w].recipes.includes(r))) continue;
      const m = Math.min(left[y], left[w]);
      left[y] -= m;
      left[w] -= m;
      shared += m;
    }
  return left.reduce((a, b) => a + b, 0) + shared;
}
