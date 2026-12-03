// "1 Stange Zimt" is a cinnamon stick, not ground cinnamon: the unit "Stange" is kept as part of the name for the items sold as sticks. Pure, no Obsidian.
// Tested in tests/unitGr.test.ts.
import { ingredientKey } from "./ingredientKey";

/** Item (its ingredientKey) → name of the stick form, singular and plural. */
const STICKS: [string, string, string][] = [
  [ingredientKey("Zimt"), "Zimtstange", "Zimtstangen"],
  [ingredientKey("Vanille"), "Vanilleschote", "Vanilleschoten"],
  [ingredientKey("Sellerie"), "Stangensellerie", "Stangensellerie"],
];

const STALK = /^stangen?$/iu;

/**
 * The name for a stalk or stick unit in front of an item sold as sticks: "1 Stange Zimt" → "Zimtstange", "2 Stangen Vanille" →
 * "Vanilleschoten", "2 Stangen Sellerie" → "Stangensellerie". The unit then falls away (the pieces are the sticks). Undefined for
 * any other item or unit, which keep their reading ("1 Stange Lauch").
 */
export function stickName(unit: string | undefined, name: string, amount: number | undefined): string | undefined {
  if (!unit || !STALK.test(unit)) return undefined;
  const hit = STICKS.find(([key]) => key === ingredientKey(name));
  return hit ? (amount !== undefined && amount > 1 ? hit[2] : hit[1]) : undefined;
}
