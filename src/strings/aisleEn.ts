// English interface strings of the shopping list's categories (#233); added to src/strings/en.ts by src/i18n.ts.
import type { aisleDe } from "./aisleDe";

export const aisleEn: Record<keyof typeof aisleDe, string> = {
  shoppingSort: "Sort",
  shoppingSortAisle: "By category",
  shoppingSortLabel: "Sort:",
  shoppingSortAzName: "A to Z",
  shoppingSortZaName: "Z to A",
  shoppingSortAz: "A–Z",
  shoppingSortZa: "Z–A",
  aisleProduce: "Produce",
  aisleBakery: "Bread & bakery",
  aisleDairy: "Dairy & chilled",
  aisleMeat: "Meat & fish",
  aisleDry: "Dry goods & baking",
  aisleCans: "Cans & jars",
  aisleSpices: "Spices, oil & vinegar",
  aisleSweets: "Sweets & snacks",
  aisleFrozen: "Frozen",
  aisleDrinks: "Drinks",
  aisleHousehold: "Household",
  aisleOther: "More",
};
