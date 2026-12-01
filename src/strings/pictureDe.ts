// German strings of pictures for recipes saved from AI ideas (ADR 0013, #267); added to src/strings/de.ts by src/i18n.ts.
export const pictureDe = {
  picErrKey: "Der KI-Schlüssel wird für Bilder abgelehnt.",
  picErrPaid: "Google erzeugt Bilder nur mit einem bezahlten Schlüssel (Abrechnung in Google AI Studio aktivieren).",
  picErrLimit: "Dein KI-Anbieter meldet zu viele Anfragen oder kein Guthaben für Bilder.",
  picErrModel: "Das Bildmodell kennt dein Anbieter nicht. Prüfe „Bildmodell“ in den Einstellungen.",
  picErrAddress: "Dein Anbieter hat unter dieser Adresse keine Bilder-Schnittstelle.",
  picErrDetail: "Dein Anbieter hat das Bild abgelehnt ({detail}).",
  picErrHttp: "Dein Anbieter hat die Bildanfrage mit Fehler {status} beantwortet.",
  picErrTimeout: "Dein Anbieter hat für das Bild zu lange gebraucht.",
  picErrBad: "Die Bildanfrage hat kein brauchbares Bild geliefert.",
  picAiFailed: "Kein Bild von deiner KI: {reason} Das Rezept hat stattdessen ein Foto oder eine Zeichnung bekommen.",
  picPriceRange: "{min} bis {max}",
  cookPicTitle: "Ein Bild für deine Rezepte?",
  cookPicAsk:
    "Deine KI kann zu jedem Rezept, das du speicherst, auch ein Bild erzeugen. Das ist eine weitere Anfrage an deinen Anbieter, etwa {price} Cent pro Bild, die er dir berechnet. Du kannst das in den Einstellungen ändern.",
  cookPicChanged: "Der Preis hat sich geändert, jetzt etwa {price} Cent pro Bild. Bitte lies die Frage noch einmal.",
  cookPicYes: "Ja, Bilder erzeugen",
  cookPicNo: "Nein, freie Fotos oder Zeichnungen nehmen",
  setAiPictures: "Bilder von deiner KI",
  briefAiPictures: "Deine KI ein Bild zu einem Rezept aus einer Idee erzeugen lassen (kostet wenige Cent).",
  setAiPicturesDesc:
    "Wenn du eine Idee aus „Was koche ich?“ speicherst, kann dein KI-Anbieter mit demselben Schlüssel ein Bild des Gerichts erzeugen (wenige Cent pro Bild, den Preis nennt die Frage). Einmal fragen: fragt vor dem ersten Bild und merkt sich deine Antwort. Ohne Bild von der KI kommt ein frei lizenziertes Foto oder eine Zeichnung.",
  setPicAsk: "Einmal fragen",
  setPicOn: "Ja, Bilder erzeugen",
  setPicOff: "Keine Bilder von der KI",
  setAiImageModel: "Bildmodell",
  briefAiImageModel: "Das Modell, das die Bilder erzeugt. Leer: das des Anbieters.",
  setAiImageModelDesc:
    "Nur für Bilder von deiner KI. Leer gilt der Vorschlag deines Anbieters (OpenAI: gpt-image-2, Google Gemini: gemini-2.5-flash-image).",
  setFindPhotos: "Nach einem freien Foto suchen",
  briefFindPhotos:
    "Ohne Bild von deiner KI: für eine gespeicherte Idee ein frei lizenziertes Foto bei Openverse suchen.",
  setFindPhotosDesc:
    "Nur wenn du eine Idee als Rezept speicherst und deine KI kein Bild erzeugt: Ein englischer Suchbegriff geht an Openverse (api.openverse.org, ohne Konto), das offen lizenzierte Fotos liefert (CC0, gemeinfrei, CC BY, CC BY-SA). Autor und Lizenz stehen in der Notiz unter dem Bild. Aus: das Rezept bekommt eine Zeichnung.",
};
