// Example for the page "Shopping plan" with units and packs (?einheiten=1 together with ?einkaufsplan=1&preise=1, #304): spoons, a cup,
// a pinch, 150 g of limes against a pack of 5 pieces (#410), a cube of yeast, a stick of butter, herbs, 80 g of parsley and 20 g of dill against a bunch (#429), 750 g of powdered sugar that two pack sizes cover cheaper together than one, and (German
// notes only) vanilla sugar that only a vanillin sugar substitute prices: the plan marks it "Ersatz: ..., geschätzt" (#370).
import type { NoteLang } from "../src/noteFormat";

/** Lines for the end of the example shopping list. */
export const unitsList = (lang: NoteLang): string =>
  lang === "de"
    ? "\n## Einheiten\n\n- [ ] 750 g Puderzucker\n- [ ] 2 EL Butter\n- [ ] 1 Tasse Milch\n- [ ] 2 Zweige Thymian\n- [ ] 1 Prise Salz\n- [ ] 150 g Limetten\n- [ ] 80 g Petersilie\n- [ ] 20 g Dill\n- [ ] 1 Würfel Hefe\n- [ ] 10 g Hefe\n- [ ] 1 Päckchen Vanillezucker\n"
    : "\n## Units\n\n- [ ] 750 g powdered sugar\n- [ ] 2 tbsp butter\n- [ ] 1 cup milk\n- [ ] 2 sprigs thyme\n- [ ] 1 pinch salt\n- [ ] 150 g limes\n- [ ] 80 g parsley\n- [ ] 20 g dill\n- [ ] 1 stick butter\n- [ ] 1 tsp yeast\n";

const ROWS: [string, string, string, string, string, string][] = [
  ["Powdered sugar", "Puderzucker", "0.99", "250 g", "r-sugar-s", "/p/sugar-s"],
  ["Powdered sugar", "Puderzucker", "1.49", "500 g", "r-sugar-l", "/p/sugar-l"],
  ["Fresh thyme", "Frischer Thymian", "1.29", "1 pot", "r-thyme", "/p/thyme"],
  ["Sea salt", "Meersalz", "0.69", "500 g", "r-salt", "/p/salt"],
  ["Parsley", "Petersilie", "0.99", "1 Bund", "r-parsley", "/p/parsley"],
  ["Dill", "Dill", "0.89", "1 Bund", "r-dill", "/p/dill"],
  ["Limes", "Limetten", "1.29", "5 Stück", "r-limes", "/p/limes"],
  ["Yeast", "Hefe", "0.50", "42 g", "r-yeast", "/p/yeast"],
  ["Vanillin sugar", "Vanillinzucker", "0.29", "8 g", "r-vanillin", "/p/vanillin"],
];

/** The example prices note of Aldi with these products added to its regular prices (after the last regular row). */
export function withUnitsRows(note: string, lang: NoteLang): string {
  const rows = ROWS.map(
    ([en, de, price, amount, id, page]) =>
      `| ${lang === "de" ? de : en} | | ${price} | ${amount} | | | {{-1}} | regular | ${id} | ${page} |`,
  );
  const lines = note.split("\n");
  const last = lines.map((l) => /\| (regular|earlier) \|/.test(l)).lastIndexOf(true);
  lines.splice(last + 1, 0, ...rows);
  return lines.join("\n").replace(/^regular: (\d+)$/m, (_m, n: string) => `regular: ${Number(n) + rows.length}`);
}
