// The Stores note of the preview (?laeden=1 opens the page "Stores & prices"; laeden=leer: empty note). The page changes it with the
// same function the plugin uses (src/storesEdit.ts).
import type { NoteLang } from "../src/noteFormat";
import { applyStoresEdit, type StoresEdit } from "../src/storesEdit";

const EXAMPLE = {
  en: `# Stores

## Lidl
- Place: Berlin, 10115
- Distance: 1.5 km
- Tip: Plus card at the till

## Aldi
- Distance: 3 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milk | Milbona | 1.09 | 1 l |  |  | 2026-11-20 | receipt |
| Aldi | Milk |  | 0.99 | 1 l | 2026-11-26 | 2026-12-06 | 2026-11-26 | flyer (app) |
| Lidl | Flour |  | 1.19 | 1 kg |  |  | 2026-08-02 | manual |
| Rewe | Flour |  | 1.49 | 1 kg |  |  | 2026-11-20 | manual |
| Aldi | Tomatoes |  | 2.99 | per kg |  |  | 2026-11-29 | manual |
`,
  de: `# Läden

## Lidl
- Ort: Berlin, 10115
- Entfernung: 1,5 km
- Tipp: Plus-Karte an der Kasse

## Aldi
- Entfernung: 3 km

## Preise

| Laden | Artikel | Marke | Preis | Menge | Ab | Bis | Gesehen | Quelle |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lidl | Milch | Milbona | 1,09 | 1 l |  |  | 2026-11-20 | Kassenbon |
| Aldi | Milch |  | 0,99 | 1 l | 2026-11-26 | 2026-12-06 | 2026-11-26 | Prospekt (app) |
| Lidl | Mehl |  | 1,19 | 1 kg |  |  | 2026-08-02 | manuell |
| Rewe | Mehl |  | 1,49 | 1 kg |  |  | 2026-11-20 | manuell |
| Aldi | Tomaten |  | 2,99 | je kg |  |  | 2026-11-29 | manuell |
`,
};

export function previewStores(lang: NoteLang, empty: boolean, render: () => void) {
  let text = empty ? "" : EXAMPLE[lang];
  return {
    text: () => text,
    edit: (e: StoresEdit): Promise<"changed" | "same" | "failed"> => {
      const heading = lang === "de" ? "# Läden\n" : "# Stores\n";
      const next = applyStoresEdit(text || heading, e, lang);
      const changed = next !== (text || heading) && next !== text;
      text = next;
      render();
      return Promise.resolve(changed ? "changed" : "same");
    },
  };
}
