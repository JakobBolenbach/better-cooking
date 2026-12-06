// Brand to kind (issue #319, owner decision E8 of 06.12.2026): Fristo's market page names a drink by brand and variety only ("SilberQuelle",
// "Naturell"), never with a word like "Mineralwasser" or "Bier", so a list item of that name finds no Fristo price. This table gives the
// most common brands of a drinks store their kind. The kind is one extra word that only the matcher reads (`MatchProduct.extra`); it is never
// written to a note, shown, or put into a title, and nothing is guessed from the pack text or the unit price (they do not separate water,
// lemonade and beer safely). A brand that is not in the table has no kind, and its drink is found by brand or variety as before.
//
// To extend it: add the brand to a row of BRANDS (spelling and case do not matter, "Beck's" and "becks" are one). Add only a brand whose range is
// (nearly) one kind, from public knowledge of the brand, never from a guess; a wrong price is worse than none. A brand with a flavoured or
// mixed variant lists the words of the variety that cancel the kind in `except` (a "Krombacher Radler" is no plain beer; "Apfelschorle" is caught
// as a compound). A brand whose range is mixed (a juice maker with lemonades and iced teas) needs those words in `except`, or stays out. Add a test row in
// tests/chains/brandKinds.test.ts. Pure data and one lookup, no Obsidian, no network.

import { foldName } from "../shopPrices";

interface KindRow {
  /** The generic word the drink is called ("Mineralwasser"), as a shopping list writes it. */
  kind: string;
  /** Words of the variety (folded) that make it another drink: no kind is given then. Fristo writes varieties as compounds ("Apfelschorle"), so a word of 4 letters or more counts when any word of the title contains it, a shorter one as a whole word or a word ending ("Eistee"). */
  except?: readonly string[];
  brands: readonly string[];
}

const FLAVOURED = [
  "orange",
  "zitrone",
  "limette",
  "limonade",
  "schorle",
  "fruit",
  "fruity",
  "apfel",
  "kirsche",
  "pfirsich",
  "tee",
  "eistee",
  "lemon",
  "grapefruit",
  "mandarine",
  "maracuja",
  "himbeere",
  "johannisbeere",
  "ananas",
  "mango",
  "kiwi",
  "mix",
  "limo",
  "cola",
  "saft",
  "aroma",
  "wellness",
];
const MIXED_BEER = [
  "radler",
  "shandy",
  "limo",
  "cola",
  "spezi",
  "lemon",
  "grapefruit",
  "fassbrause",
  "alster",
  "mix",
  "zitrone",
  "orange",
  "limette",
];
const NOT_JUICE = ["schorle", "limo", "limonade", "eistee", "tee", "water", "cola", "mix", "drink", "sprudel", "near"];

const ROWS: readonly KindRow[] = [
  {
    kind: "Mineralwasser",
    except: FLAVOURED,
    brands: [
      "SilberQuelle",
      "Gerolsteiner",
      "Vilsa",
      "Volvic",
      "Evian",
      "Apollinaris",
      "Selters",
      "Staatl. Fachingen",
      "Rhönsprudel",
    ],
  },
  {
    kind: "Bier",
    except: MIXED_BEER,
    brands: [
      "Krombacher",
      "Veltins",
      "Warsteiner",
      "Bitburger",
      "Radeberger",
      "Erdinger",
      "Paulaner",
      "Beck's",
      "Jever",
      "Köstritzer",
      "Flensburger",
      "Holsten",
      "Oettinger",
      "Hasseröder",
    ],
  },
  { kind: "Cola", brands: ["Coca-Cola", "Pepsi"] },
  { kind: "Limonade", brands: ["Fanta", "Sprite", "Mezzo Mix", "Sinalco", "Libella"] },
  { kind: "Saft", except: NOT_JUICE, brands: ["Granini", "Hohes C", "Rauch", "Valensina", "Beckers Bester"] },
  { kind: "Energydrink", brands: ["Red Bull", "Monster"] },
];

const key = (s: string): string => foldName(s).replace(/ /g, "");

const BY_BRAND = new Map<string, KindRow>(ROWS.flatMap((r) => r.brands.map((b) => [key(b), r] as const)));

/** The kind word of a drink the table knows by brand and variety, else undefined. Only the chain "fristo" has a table. */
export function kindOf(chain: string | undefined, brand: string | undefined, title: string): string | undefined {
  if (chain !== "fristo" || !brand) return undefined;
  const row = BY_BRAND.get(key(brand));
  if (!row) return undefined;
  const words = foldName(title).split(" ");
  return row.except?.some((w) => words.some((t) => (w.length >= 4 ? t.includes(w) : t === w || t.endsWith(w))))
    ? undefined
    : row.kind;
}
