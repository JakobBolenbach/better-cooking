// Preview of the page "Cards" (#238): ?karten=1 opens it with invented example cards (karten=leer: none). A note in memory changed with
// the same function the plugin uses (src/cardsNote.ts); a photo is shown from a drawn picture, a picked file from the file itself.
import { applyCardEdit } from "../src/cardsNote";
import type { CardsApi } from "../src/ui/cardsUi";
import { toast } from "./previewToast";

const EXAMPLE = `# Kundenkarten

## Beispielmarkt
- Nummer: 4006381333931
- Typ: EAN-13

## Testpost
- Nummer: 12345678
- Typ: EAN-8

## Paketstation
- Nummer: PAKET 2026-0042
- Typ: Code 128

## Beispiel QR
- Nummer: LP-0000-1111-2222
- Typ: QR

## Ausgedachte App
- Typ: App

## Kartenfoto
![[kartenfoto.png]]

## Falsche Prüfziffer
- Nummer: 4006381333932
- Typ: EAN-13
`;

const PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" rx="24" fill="#2a6f4e"/><text x="240" y="160" font-size="42" font-family="sans-serif" fill="#fff" text-anchor="middle">Beispielkarte</text></svg>`;

export function previewCards(o: { mode: string | null; english: boolean; render: () => void }): CardsApi {
  let text = o.mode === "leer" ? "" : EXAMPLE;
  return {
    get text() {
      return text;
    },
    onEdit: (edit) => {
      const r = applyCardEdit(text, edit, o.english ? "en" : "de", o.english ? "Loyalty cards" : "Kundenkarten");
      text = r.text;
      o.render();
      return Promise.resolve(r.result);
    },
    onPhotoDrop: (target) => toast(`Foto ${target} würde in den Papierkorb gelegt`),
    onPhoto: (_card, file) => {
      toast(`Foto ${file.name} würde im Anhänge-Ordner gespeichert`);
      return Promise.resolve("kartenfoto.png");
    },
    photoUrl: (target) => (target === "kartenfoto.png" ? `data:image/svg+xml,${encodeURIComponent(PHOTO)}` : null),
    onOpenNote: () => toast("öffnen Kundenkarten"),
  };
}
