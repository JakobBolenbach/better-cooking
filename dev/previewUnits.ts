// Example for the page "Shopping plan" with units and packs (?einheiten=1 together with ?einkaufsplan=1&preise=1, #304): spoons, a cup,
// a pinch, herbs, and 750 g of powdered sugar that two pack sizes cover cheaper together than one.
import type { NoteLang } from "../src/noteFormat";

/** Lines for the end of the example shopping list. */
export const unitsList = (lang: NoteLang): string =>
  lang === "de"
    ? "\n## Einheiten\n\n- [ ] 750 g Puderzucker\n- [ ] 2 EL Butter\n- [ ] 1 Tasse Milch\n- [ ] 2 Zweige Thymian\n- [ ] 1 Prise Salz\n- [ ] 2 Päckchen Backpulver\n- [ ] 1 TL Backpulver\n"
    : "\n## Units\n\n- [ ] 750 g powdered sugar\n- [ ] 2 tbsp butter\n- [ ] 1 cup milk\n- [ ] 2 sprigs thyme\n- [ ] 1 pinch salt\n- [ ] 2 packets baking powder\n- [ ] 1 tsp baking powder\n";

const ROWS: [string, string, string, string, string, string][] = [
  ["Powdered sugar", "Puderzucker", "0.99", "250 g", "r-sugar-s", "/p/sugar-s"],
  ["Powdered sugar", "Puderzucker", "1.49", "500 g", "r-sugar-l", "/p/sugar-l"],
  ["Fresh thyme", "Frischer Thymian", "1.29", "1 pot", "r-thyme", "/p/thyme"],
  ["Sea salt", "Meersalz", "0.69", "500 g", "r-salt", "/p/salt"],
  ["Baking powder", "Backpulver", "0.59", "4 Päckchen", "r-bp", "/p/bp"],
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
