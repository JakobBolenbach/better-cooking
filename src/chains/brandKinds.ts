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
  /** Plain varieties (whole words of the title): only a title with one of them gets the kind. Without it every variety that is not excluded does. */
  only?: readonly string[];
  /** Words of the variety that make it another drink: no kind then. Fristo writes varieties as compounds ("Apfelschorle"), so a word of 4 letters or more counts when any word of the title contains it, a shorter one as a whole word or a word ending ("Eistee"). */
  except?: readonly string[];
  brands: readonly string[];
}

const FLAVOURED = [
  "orange", "zitrone", "limette", "limonade", "schorle", "fruit", "fruity", "apfel", "apple", "kirsche", "cherry", "pfirsich", "tee", "tea",
  "eistee", "lemon", "grapefruit", "mandarine", "maracuja", "himbeere", "johannisbeere", "erdbeere", "holunder", "ingwer", "minze", "beere",
  "berry", "melone", "ananas", "mango", "kiwi", "mix", "limo", "cola", "saft", "aroma", "wellness", "plus", "energy", "curuba",
]; // prettier-ignore
const MIXED_BEER = [
  "radler", "shandy", "limo", "cola", "spezi", "lemon", "grapefruit", "fassbrause", "alster", "mix", "zitrone", "orange", "limette", "apfel",
  "apple", "kirsche", "cherry", "himbeere", "curuba", "energy", "tee", "tea", "schorle",
]; // prettier-ignore
const NOT_JUICE = [
  "schorle", "limo", "limonade", "eistee", "tee", "tea", "ice", "water", "cola", "mix", "drink", "sprudel", "near", "energy", "bluna",
]; // prettier-ignore
const NOT_LEMONADE = ["tee", "tea", "schorle", "water", "wasser", "saft", "energy", "bier", "near", "mineral"]; // prettier-ignore
const NOT_ENERGY = ["rehab", "java", "tee", "tea", "juiced", "coffee", "kaffee", "mule", "aqua", "saft", "schorle"]; // prettier-ignore

const ROWS: readonly KindRow[] = [
  {
    kind: "Mineralwasser",
    only: ["naturell", "medium", "classic", "still", "spritzig", "leicht", "mineralwasser", "heilwasser"],
    except: FLAVOURED,
    brands: [
      "SilberQuelle", "Gerolsteiner", "Vilsa", "Volvic", "Evian", "Apollinaris", "Selters", "Staatl. Fachingen", "Rhönsprudel",
    ],
  },
  {
    kind: "Bier",
    only: [
      "pils", "pilsener", "export", "helles", "weizen", "hefeweizen", "weissbier", "dunkel", "lager", "kellerbier", "schwarzbier", "kristall",
      "alkoholfrei", "bier", "premium", "urtyp",
    ],
    except: MIXED_BEER,
    brands: [
      "Krombacher", "Veltins", "Warsteiner", "Bitburger", "Radeberger", "Erdinger", "Paulaner", "Beck's", "Jever", "Köstritzer", "Flensburger",
      "Holsten", "Oettinger", "Hasseröder",
    ],
  },
  {
    kind: "Cola",
    only: ["cola", "classic", "original", "zero", "light", "max", "life", "vanille", "vanilla", "cherry"],
    except: ["mix", "mezzo", "orange", "fanta", "sprite", "lemon", "zitrone", "limette", "limo", "schorle", "tee", "tea"],
    brands: ["Coca-Cola", "Pepsi"],
  },
  { kind: "Limonade", except: NOT_LEMONADE, brands: ["Fanta", "Sprite", "Mezzo Mix", "Sinalco", "Libella"] },
  {
    kind: "Saft",
    only: [
      "saft", "direktsaft", "multivitamin", "multi", "mehrfrucht", "nektar", "orange", "apfel", "ananas", "traube", "tomate", "karotte",
      "banane", "kirsch", "johannisbeere", "mango", "grapefruit", "maracuja", "pfirsich",
    ],
    except: NOT_JUICE,
    brands: ["Granini", "Hohes C", "Valensina", "Beckers Bester"],
  },
  {
    kind: "Energydrink",
    only: ["energy", "ultra", "zero", "sugarfree", "original", "edition", "editions", "classic", "white", "red", "blue", "yellow", "summer", "winter"],
    except: NOT_ENERGY,
    brands: ["Red Bull", "Monster"],
  },
]; // prettier-ignore

const key = (s: string): string => foldName(s).replace(/ /g, "");
const folded = (ws: readonly string[] | undefined): string[] => (ws ?? []).map((w) => foldName(w));

interface Prepared {
  kind: string;
  only: string[];
  except: string[];
}

/** One entry per brand key; a brand named in two rows is a mistake and fails loudly here, not by the later row winning. */
export function buildTable(rows: readonly KindRow[]): Map<string, Prepared> {
  const out = new Map<string, Prepared>();
  for (const r of rows) {
    const prepared = { kind: r.kind, only: folded(r.only), except: folded(r.except) };
    for (const b of r.brands) {
      if (out.has(key(b))) throw new Error(`brandKinds: duplicate brand ${b}`);
      out.set(key(b), prepared);
    }
  }
  return out;
}

const BY_BRAND = buildTable(ROWS);
/** The brands of the table with one plain variety each (for the test over all brands). */
export const TABLE_BRANDS: readonly { brand: string; kind: string; plain: string | undefined }[] = ROWS.flatMap((r) =>
  r.brands.map((brand) => ({ brand, kind: r.kind, plain: r.only?.[0] })),
);

/** The kind word of a drink the table knows by brand and variety, else undefined. Only the chain "fristo" has a table. */
export function kindOf(chain: string | undefined, brand: string | undefined, title: string): string | undefined {
  if (chain !== "fristo" || !brand) return undefined;
  const row = BY_BRAND.get(key(brand));
  if (!row) return undefined;
  const words = foldName(title).split(" ");
  const hit = (w: string): boolean => words.some((t) => (w.length >= 4 ? t.includes(w) : t === w || t.endsWith(w)));
  if (row.except.some(hit)) return undefined;
  if (row.only.length > 0 && !row.only.some((w) => words.includes(w))) return undefined;
  return row.kind;
}
