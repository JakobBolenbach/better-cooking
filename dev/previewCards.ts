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

## Hochkantfoto
![[hochkant.png]]

## Falsche Prüfziffer
- Nummer: 4006381333932
- Typ: EAN-13
`;

const PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" rx="24" fill="#2a6f4e"/><text x="240" y="160" font-size="42" font-family="sans-serif" fill="#fff" text-anchor="middle">Beispielkarte</text></svg>`;

const TALL = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="960"><rect width="600" height="960" rx="48" fill="#8a3b5c"/><text x="300" y="120" font-size="64" font-family="sans-serif" fill="#fff" text-anchor="middle">Oben</text><rect x="90" y="360" width="420" height="240" fill="#fff"/><path d="M120 390h20v180h-20zM160 390h10v180h-10zM190 390h30v180h-30zM240 390h10v180h-10zM270 390h20v180h-20zM320 390h40v180h-40zM380 390h10v180h-10zM410 390h30v180h-30zM460 390h20v180h-20z" fill="#000"/><text x="300" y="900" font-size="48" font-family="sans-serif" fill="#fff" text-anchor="middle">Beispielkarte hochkant</text></svg>`;
const PHOTOS: Record<string, string> = { "kartenfoto.png": PHOTO, "hochkant.png": TALL };

export function previewCards(o: {
  mode: string | null;
  english: boolean;
  mobile: boolean;
  render: () => void;
}): CardsApi {
  let text = o.mode === "leer" ? "" : EXAMPLE;
  return {
    mobile: o.mobile,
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
    photoUrl: (target) => (target in PHOTOS ? `data:image/svg+xml,${encodeURIComponent(PHOTOS[target])}` : null),
    onOpenNote: () => toast("öffnen Kundenkarten"),
  };
}
