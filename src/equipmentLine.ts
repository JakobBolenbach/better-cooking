// Kitchen equipment written as an ingredient ("1 Springform (26 cm)", "1 Mörser (optional)"): it is no ingredient, so it is not
// bought. Only the whole name counts, so foods with "form" or "schüssel" somewhere in the name are not touched. Pure, no Obsidian.
// Tested in tests/unitGr.test.ts.

const KIND = "spring|kasten|back|auflauf|muffin|tarte|torten|napfkuchen|gugelhupf|kuchen|brot|pasteten|kranz|silikon";
const EQUIPMENT = new RegExp(`^(?:(?:${KIND})?form(?:en)?|(?:rühr|salat|back)?schüsseln?|schüsseln?|mörser)$`, "iu");

/** Is the name of a line (without size and notes in brackets, comma notes) only a piece of equipment? */
export function isEquipmentName(name: string): boolean {
  const head = name.split(/[,(]/)[0].trim();
  return EQUIPMENT.test(head);
}
