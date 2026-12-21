// The Stores note of the preview for ?nahe=...: the example note plus a place, and for ?nahe=liste a stops table with made-up stores (?nahe=lidl: the same with the Lidl store switched on), one of them
// outside the radius that a search added (a leftover) and one outside the radius that is set to no, rows without a position for each reason line (no id, an id the search fills always or only inside the radius, REWE, Aldi Süd, a hand id; not the line "not found", the preview keeps no search state) and one switched off. Also the note language the preview writes in.
import fixture from "bc-fixture";
import type { NoteLang } from "../src/noteFormat";
import { detectNoteLang, linesOf } from "../src/storesNote";

export const noteLangOf = (text: string, fallback: NoteLang): NoteLang => detectNoteLang(linesOf(text)) ?? fallback;

const ROWS: [string, string, string, string, string, string][] = [
  ["Aldi Süd", "Aldi Süd Beispielweg 1", "Beispielweg 1, 50667 Köln", "50.95136, 6.94912", "osm:node/900100", "ja"],
  ["Aldi Süd", "Aldi Süd Beispielweg 2", "Beispielweg 2, 50668 Köln", "50.91220, 7.01010", "osm:node/900101", "auto"],
  ["Penny", "Penny Köln", "Beispielweg 1, 50661 Köln", "50.93110, 6.97950", "555100", "auto"],
  ["Lidl", "Lidl Köln", "Beispielweg 1, 50667 Köln", "50.97010, 6.91330", "DE90100", "nein"],
  ["Kaufland", "Kaufland Köln Beispielweg", "Beispielweg 9, 51149 Köln", "50.80100, 7.19900", "DE5100", "ja"],
  ["Aldi Nord", "Aldi Nord", "", "", "", "ja"],
  ["Kaufland", "Kaufland Hürth", "Beispielallee 3, 50354 Hürth", "", "DE5200", "ja"],
  ["REWE", "REWE Köln Beispielplatz", "Beispielplatz 2, 50667 Köln", "", "4040001", "ja"],
  ["Aldi Süd", "Aldi Süd Altbestand", "Beispielweg 7, 50667 Köln", "", "abc-12", "ja"],
  ["Penny", "Penny Musterdorf", "Dorfstraße 4, 50999 Köln", "", "555200", "auto"],
  ["Penny", "Penny ohne Nummer", "", "", "", "ja"],
  ["EDEKA", "EDEKA ohne Nummer", "", "", "", "ja"],
  ["Penny", "Penny Fernstadt", "Beispielweg 8, 80331 Fernstadt", "48.13740, 11.57550", "555300", "auto"],
  ["Lidl", "Lidl Fernstadt", "Beispielweg 6, 80331 Fernstadt", "48.13520, 11.57350", "DE90300", "nein"],
  ["Aldi Süd", "Aldi Süd Fernstadt", "Beispielweg 5, 80331 Fernstadt", "48.13900, 11.57700", "osm:node/900200", "auto"],
  ["Lidl", "Lidl Handeintrag", "Beispielweg 3, 50667 Köln", "", "hand:0123abcd", "ja"],
];
const HEAD_DE = "| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |\n| --- | --- | --- | --- | --- | --- |";
const HEAD_EN = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |";
const EN_USE: Record<string, string> = { ja: "yes", nein: "no", auto: "auto" };

/** The preview's Stores note for a mode: `leer` (empty), `ort` (place only), `liste` (place and stops); the example note otherwise. */
export function nearNote(lang: NoteLang, mode: string | null, base: string): string {
  const de = lang === "de";
  const front = `---\n${de ? "ort" : "place"}: "50667 Köln, Nordrhein-Westfalen"\n${de ? "ort-koordinaten" : "place-coordinates"}: [50.94, 6.96]\n${de ? "ort-plz" : "place-postcode"}: "50667"\n${de ? "umkreis" : "radius"}: 15\nstops-search:\n  - "penny|555300"\n---\n`;
  const title = de ? "# Läden\n" : "# Stores\n";
  if (mode === "leer") return "";
  if (mode === "ort") return `${front}${title}`;
  if (mode !== "liste" && mode !== "lidl") return base;
  // ?nahe=lidl: the list with the Lidl store switched on and no offer region known (the line about the national flyer).
  const rows = ROWS.map((r) => (mode === "lidl" && r[0] === "Lidl" ? [...r.slice(0, 5), "ja"] : r))
    .map((r) => `| ${[r[0], r[1], r[2], r[3], r[4], de ? r[5] : EN_USE[r[5]]].join(" | ")} |`)
    .join("\n");
  return `${front}${title}\n## ${de ? "Filialen" : "Branches"}\n\n${de ? HEAD_DE : HEAD_EN}\n${rows}\n`;
}

export const exampleStores = (lang: NoteLang): string => (lang === "de" ? fixture.stores : fixture.storesEn);
