// German interface strings of the picture route of the receipts (ADR 0014, route 2); added by src/i18n.ts. No dashes in the texts.
export const receiptsAiDe = {
  receiptsImageIntro:
    "Das ist ein Bild. Better Cooking hat keine eigene Texterkennung für Bilder, lesen kann es nur deine eigene KI.",
  receiptsDropHere: "Kassenbon hier ablegen",
  receiptsDropZone: "PDF oder Bild hierher ziehen oder mit {key} einfügen",
  receiptsPastePicture: "Bild einfügen",
  receiptsPasteTarget: "Hier lange tippen und Einfügen wählen",
  receiptsChosenPasted: "Eingefügtes Bild",
  receiptsChosenRemove: "Entfernen",
  receiptsChosenLabel: "Gewählte Datei",
  receiptsZoneLabel: "PDF oder Bild wählen",
  receiptsChosenPicture: "Bild gewählt: {name}",
  receiptsChosenPdf: "PDF gewählt: {name}",
  receiptsPasteNone: "In der Zwischenablage liegt kein Bild. Kopiere zuerst den Screenshot des Kassenbons.",
  receiptsPasteBlocked:
    "Dieses Gerät lässt Better Cooking die Zwischenablage nicht lesen. Tippe lange in das Feld und wähle Einfügen, oder speichere das Bild und wähle es mit „Vom Gerät wählen“.",
  receiptsDropMany: "Das sind mehrere Dateien. Lege einen Kassenbon nach dem anderen ab; es wird keine gelesen.",
  receiptsDropNone: "Das war keine Datei. Lege ein PDF oder ein Bild eines Kassenbons ab.",
  receiptsErrRead: "Datei nicht lesbar. Sie ist vielleicht gelöscht, gesperrt oder keine Datei.",
  receiptsErrType: "Diese Datei ist weder ein PDF noch ein Bild (PNG, JPEG, WebP oder HEIC). Sie wird nicht gelesen.",
  receiptsErrImageSize: "Die Datei ist größer als 15 MB. Verkleinere es oder mach ein neues Foto.",
  receiptsAiAsk:
    "Dein Bon geht erst nach deinem Klick an {provider} (Modell {model}), nicht vorher. Auf dem Bild ist alles zu sehen, was auf dem Kassenbon steht, auch die Ziffern deiner Karte, deine Kundennummer und die TSE Daten, und es geht an diesen Anbieter. Es gelten dessen Bedingungen und dein Kontingent wird belastet. Das Plugin speichert diese Angaben nicht, außer im Original, wenn du es behältst, und fragt sie nicht ab.",
  receiptsAiUnsure:
    "Ob dein Modell Bilder versteht, weiß Better Cooking nicht. Wenn nicht, meldet der Anbieter einen Fehler.",
  receiptsAiButton: "Mit meiner KI lesen",
  receiptsAiReading: "Die KI liest",
  receiptsAiNone:
    "Zum Lesen von Bildern brauchst du eine eigene KI, die Bilder versteht (Anthropic, OpenAI oder kompatibel, zum Beispiel Gemini). Richte sie in den Einstellungen ein. Es wurde nichts gesendet. Für ein PDF mit Text brauchst du keine KI.",
  receiptsAiNoImages:
    "Das Modell {model} bei {provider} versteht keine Bilder. Wähle in den Einstellungen ein Modell mit Bildeingabe. Es wurde nichts gesendet.",
  receiptsAiDecode:
    "Das Bild konnte hier nicht gelesen werden (Format oder Gerät). Speichere es als PNG oder JPEG oder mach einen Screenshot. Es wurde nichts gesendet.",
  receiptsAiTooTall:
    "Das Bild ist zu lang für einen Kassenbon (mehr als 8 Abschnitte). Schneide es zu oder mach ein neues Foto. Es wurde nichts gesendet.",
  receiptsAiTooBig:
    "Das Bild ist nach dem Verkleinern noch zu groß für eine Anfrage (4 MB je Abschnitt, 12 MB insgesamt). Es wurde nichts gesendet.",
  receiptsAiPdfDraw:
    "Die Seiten dieses PDFs konnten hier nicht als Bild gezeichnet werden. Mach einen Screenshot oder ein Foto des Kassenbons und wähle das Bild. Es wurde nichts gesendet.",
  receiptsAiNoJson: "Die Antwort der KI war kein lesbarer Kassenbon. Du kannst es noch einmal versuchen.",
  receiptsAiNotReceipt: "Die KI sieht auf dem Bild keinen Kassenbon ({reason}).",
  receiptsAiNoTotal: "Die KI hat keine Summe gefunden. Dann ist es kein vollständiger Kassenbon.",
  receiptsAiNoLines: "Die KI hat keine Artikelzeilen gefunden.",
  receiptsAiCrop: "Schneide das Foto auf den Bon zu. Das spart Kontingent und liest genauer.",
  receiptsAiTooLong:
    "Die Antwort der KI wurde abgeschnitten, der Bon ist zu lang für eine Anfrage. Teile das Bild oder schneide es zu. Es wird nichts erneut gesendet.",
  receiptsAiBusy: "Die KI liest gerade einen Bon. Warte, bis sie fertig ist.",
  receiptsAiEdge:
    "An den Schnittstellen der Abschnitte können Zeilen doppelt stehen oder fehlen, vor allem bei einer Abweichung.",
  receiptsAiCheck:
    "Diese Zeilen hat deine KI aus dem Bild gelesen und können falsch sein. Vergleiche sie mit dem Kassenbon, bevor du speicherst.",
};
