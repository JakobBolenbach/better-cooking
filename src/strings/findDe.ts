// German strings of "Find stores" on the page "Stores & prices" (#238, ADR 0012 "Markets"); added to src/strings/de.ts by src/i18n.ts.
export const findDe = {
  findOpen: "Läden finden",
  findOther: "Anderer Laden (Preise von Hand)",
  findTitle: "Läden finden",
  findQuery: "PLZ oder Ort",
  findQueryHint: "Zum Beispiel 50667 Köln. Für Kaufland brauchst du auch den Ort.",
  findChains: "Ketten",
  findSearch: "Suchen",
  findCancel: "Abbrechen",
  findClose: "Fertig",
  findAsking: "Suche bei {chain} …",
  findPrivacy:
    "Beim Suchen lädt Better Cooking die Marktlisten der angekreuzten Ketten und sucht auf deinem Gerät darin. PLZ und Ort werden nicht gesendet. Die Marktliste von Penny ist etwa 4 MB groß, die Sitemap von Kaufland etwa 1,5 MB. Bei Kaufland werden dafür die Seiten der Märkte im Ort gelesen (bis zu 41 Seiten, etwa 41 Sekunden).",
  findFetching: "Preise werden gerade geholt. Danach kannst du suchen.",
  findNeedQuery: "Gib eine PLZ oder einen Ort ein.",
  findNeedChain: "Kreuze mindestens eine Kette an.",
  findAldiNote: "Kein Markt nötig. Ein Eintrag für alle Märkte der Kette; die Preise können je Markt etwas abweichen.",
  findAldiNordHidden:
    "Aldi Nord hat hier wahrscheinlich keine Märkte, hier ist Aldi Süd. Über „Laden hinzufügen“ lässt sich die Kette trotzdem eintragen.",
  findAldiSuedHidden:
    "Hier ist wahrscheinlich das Gebiet von Aldi Nord, deshalb wird Aldi Süd nicht angeboten. Über „Laden hinzufügen“ lässt sich die Kette trotzdem eintragen.",
  findAdd: "Hinzufügen",
  findAddLabel: "{label} hinzufügen",
  findAdded: "hinzugefügt",
  findNone: "Kein Markt gefunden.",
  findAmbiguous: "Bitte PLZ angeben.",
  findNeedsTown: "Bitte auch den Ort angeben.",
  findChanged: "Seite geändert, Update nötig.",
  findBlocked: "Nicht verfügbar: die Seite lehnt die Anfrage ab.",
  findOffline: "Keine Verbindung.",
  findError: "Etwas ist schiefgelaufen.",
  findCancelled: "Abgebrochen.",
  findClash:
    "Diesen Laden gibt es schon, oder der Name ist vergeben. Die Notiz hat sich vielleicht geändert; such noch einmal.",
  findSaved: "{name} hinzugefügt. Jetzt kannst du die Preise holen.",
  findAnnounce: "{name} hinzugefügt",
} as const;
