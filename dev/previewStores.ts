// The Stores note of the preview (?laeden=1 opens the page "Stores & prices"; laeden=leer: empty note). The page changes it with the
// same function the plugin uses (src/storesEdit.ts).
import type { NoteLang } from "../src/noteFormat";
import { editStoresNote, type StoresEdit } from "../src/storesEdit";
import type { StoresResult } from "../src/ui/storesUi";

const EXAMPLE = {
  en: `# Stores

## Lidl
- Place: Berlin, 10115
- Distance: 1.5 km
- Tip: Plus card at the till

## Aldi
- Distance: 3 km

## Rewe
- Distance: 0.8 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milk | Milbona | 1.09 | 1 l |  |  | 2026-11-20 | receipt |
| Aldi | Milk |  | 0.99 | 1 l | 2026-11-26 | 2026-12-06 | 2026-11-26 | flyer (app) |
| Lidl | Flour |  | 1.19 | 1 kg |  |  | 2026-08-02 | manual |
| Rewe | Flour |  | 1.49 | 1 kg |  |  | 2026-11-20 | manual |
| Aldi | Sugar |  | 1.09 | 1 kg |  |  | 2026-11-20 | manual |
| Lidl | Sugar |  | 1.15 | 1 kg |  |  | 2026-11-20 | manual |
| Aldi | Butter |  | 1.79 | 250 g |  |  | 2026-11-20 | receipt |
| Rewe | Butter |  | 1.99 | 250 g | 2026-11-30 | 2026-12-02 | 2026-11-30 | flyer |
| Lidl | Eggs |  | 2.19 | 10 |  |  | 2026-11-20 | receipt |
| Rewe | Onions |  | 1.29 | 1 kg |  |  | 2026-11-20 | manual |
| Rewe | Coconut milk |  | 1.19 | 400 ml |  |  | 2026-11-20 | manual |
| Aldi | Red lentils |  | 1.39 | 500 g |  |  | 2026-11-20 | manual |
| Aldi | Tomatoes |  | 2.99 | per kg |  |  | 2026-11-29 | manual |
`,
  de: `# Läden

## Lidl
- Ort: Berlin, 10115
- Entfernung: 1,5 km
- Tipp: Plus-Karte an der Kasse

## Aldi
- Entfernung: 3 km

## Rewe
- Entfernung: 0,8 km

## Preise

| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milch | Milbona | 1,09 | 1 l |  |  | 2026-11-20 | Kassenbon |
| Aldi | Milch |  | 0,99 | 1 l | 2026-11-26 | 2026-12-06 | 2026-11-26 | Prospekt (app) |
| Lidl | Mehl |  | 1,19 | 1 kg |  |  | 2026-08-02 | manuell |
| Rewe | Mehl |  | 1,49 | 1 kg |  |  | 2026-11-20 | manuell |
| Aldi | Zucker |  | 1,09 | 1 kg |  |  | 2026-11-20 | manuell |
| Lidl | Zucker |  | 1,15 | 1 kg |  |  | 2026-11-20 | manuell |
| Aldi | Butter |  | 1,79 | 250 g |  |  | 2026-11-20 | Kassenbon |
| Rewe | Butter |  | 1,99 | 250 g | 2026-11-30 | 2026-12-02 | 2026-11-30 | Prospekt |
| Lidl | Eier |  | 2,19 | 10 |  |  | 2026-11-20 | Kassenbon |
| Rewe | Zwiebeln |  | 1,29 | 1 kg |  |  | 2026-11-20 | manuell |
| Rewe | Kokosmilch |  | 1,19 | 400 ml |  |  | 2026-11-20 | manuell |
| Aldi | rote Linsen |  | 1,39 | 500 g |  |  | 2026-11-20 | manuell |
| Aldi | Tomaten |  | 2,99 | je kg |  |  | 2026-11-29 | manuell |
`,
};

/** `noKm`: the example without distances (the plan then ranks by prices and per-store cost). */
export function previewStores(lang: NoteLang, empty: boolean, render: () => void, noKm = false) {
  let text = empty ? "" : noKm ? EXAMPLE[lang].replace(/^- (Distance|Entfernung):.*\n/gm, "") : EXAMPLE[lang];
  return {
    text: () => text,
    edit: (e: StoresEdit): Promise<StoresResult> => {
      const heading = lang === "de" ? "# Läden\n" : "# Stores\n";
      const r = editStoresNote(text || heading, e, lang);
      if (r.reason === "written") text = r.text;
      render();
      return Promise.resolve(r.reason);
    },
  };
}
