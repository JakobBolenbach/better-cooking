// German strings of the summary of a price fetch (#238, ADR 0012); added to src/strings/de.ts by src/i18n.ts.
export const fetchDe = {
  fetchOfferN: "{n} Angebote",
  fetchOffer1: "1 Angebot",
  fetchRegularN: "{n} Normalpreise",
  fetchRegular1: "1 Normalpreis",
  fetchNothingNew: "nichts Neues",
  fetchDropped: "{n} Zeilen nicht übernommen",
  fetchOk: "{name}: {parts} ✓",
  fetchPartial: "{name}: {parts}, aber nicht alles gelesen",
  fetchBlocked:
    "{name} hat die Anfrage abgelehnt (die Seite sperrt automatische Abfragen). Die bisherigen Preise bleiben.",
  fetchBlockedKept:
    "{name} hat die Anfrage abgelehnt (die Seite sperrt automatische Abfragen). Die Preise vom {day} bleiben.",
  fetchChanged: "Die Seite von {name} hat sich geändert; Better Cooking braucht ein Update.",
  fetchOffline: "{name}: keine Verbindung. Die bisherigen Preise bleiben.",
  fetchError: "{name}: etwas ist schiefgegangen. Die bisherigen Preise bleiben.",
  fetchUnavailable: "{name}: nicht verfügbar (Preise von Hand)",
  fetchNoMarket: "{name}: noch kein Markt gewählt",
  fetchMarketGone: "{name}: Markt nicht mehr gefunden, bitte neu suchen",
  fetchForeign: "{name}: Die Notiz im Preise-Ordner stammt nicht von Better Cooking und bleibt unverändert.",
  fetchCancelled: "{name}: abgebrochen",
  fetchButton: "Preise holen",
  fetchAgain: "Erneut holen",
  fetchAgainHint: "Holt alles noch einmal, auch was frisch ist.",
  fetchMore: "Weitere Aktionen zum Preise holen",
  fetchCancel: "Abbrechen",
  fetchRunning: "Preise werden geholt …",
  fetchStepWaiting: "wartet",
  fetchStepOffers: "Angebote …",
  fetchStepRegular: "Normalpreise …",
  fetchStepFlyer: "Prospekt wird geladen …",
  fetchStepReading: "Prospekt wird gelesen …",
  fetchSeconds: "{n} s",
  fetchStepDone: "fertig",
  fetchLargeLine:
    "Lidl-Angebote stehen im Wochenprospekt (PDF, ca. {mb} MB). Er wird nur auf deinen Tipp geholt, nie von selbst.",
  fetchLargeButton: "Lidl-Prospekt holen (ca. {mb} MB)",
  fetchLargeTitle: "Lidl-Prospekt laden?",
  fetchLargeText:
    "Der Prospekt ist eine PDF-Datei von etwa {mb} MB. Better Cooking lädt sie, liest die Angebote und wirft die Datei sofort weg; sie wird nirgends gespeichert. Pro Woche und Region wird sie nur einmal geladen, außer du tippst auf „Prospekt neu laden“. Am besten im WLAN: Mit mobilen Daten kann das viel Datenvolumen verbrauchen, und „Abbrechen“ beendet nur das Warten, die Übertragung kann im Hintergrund zu Ende laufen.",
  fetchLargeSent:
    "Gesendet werden nur die Adressen der Seiten, darin die Prospekt-ID und die Angebotsregion deines Ladens (aus seinem Ort abgeleitet), ohne Cookies und ohne weitere Angaben zu dir. Lidl blendet in seinem Prospekt-Betrachter den Download-Knopf aus; die Adresse der Datei ist trotzdem öffentlich.",
  fetchLargeYes: "Ja, Prospekt laden",
  fetchLargeAgain: "Prospekt neu laden (ca. {mb} MB)",
  fetchLargeAgainHint: "Der Prospekt dieser Woche wurde schon gelesen. Neu laden holt ihn noch einmal.",
  fetchLargeMobile:
    "Auf dem Telefon braucht eine Datei dieser Größe viel Arbeitsspeicher, und Obsidian kann sich beim Lesen beenden. Am besten im WLAN und andere Apps vorher schließen.",
  fetchLargeReadBefore:
    "{name}: Der Prospekt dieser Woche wurde schon gelesen und lieferte keine brauchbaren Angebote, deshalb wird er nicht bei jedem Tipp neu geladen. „Prospekt neu laden“ holt ihn noch einmal.",
  fetchLargeUnusable:
    "{name}: Der Prospekt wurde gelesen, aber es ließen sich nicht genug Angebote übernehmen (ein Prospekt anderer Art, oder das Layout hat sich geändert); es wurde nichts geändert. „Prospekt neu laden“ holt ihn noch einmal.",
  fetchLargeSecond:
    "{name}: Der Prospekt einer anderen Region wurde in diesem Lauf gelesen; der Prospekt für diesen Laden folgt beim nächsten Tipp.",
  fetchLargeBusy:
    "{name}: Der vorige Download läuft noch im Hintergrund. Warte, bis er fertig ist, und tippe dann erneut.",
  fetchSummaryTitle: "Zuletzt geholt",
  fetchNone: "Noch keine Preise geholt. Ein Tipp holt Angebote und Normalpreise für deine Läden.",
  fetchStale: "Angebote vom {from}–{until} · neue Woche seit {day}",
  fetchStaleNoWeek: "Angebote sind nicht mehr aktuell",
  fetchNoFetchable:
    "Bei den Läden mit Kette fehlt noch ein Markt („Läden finden“), oder Better Cooking kennt die Kette nicht. Die Preise dort kommen von Hand.",
  fetchMissingFor: "Noch keine Preise für {stores}",
  fetchDamagedFor: "Die Preise für {stores} sind beschädigt, „Preise holen“ schreibt sie neu.",
  fetchNoChain: "Tippe unter „Läden & Preise“ auf „Läden finden“, dann kann Better Cooking die Preise holen.",
  fetchConfirmTitle: "Preise aus dem Netz holen?",
  fetchConfirmIntro:
    "Better Cooking liest die öffentlichen Angebotsseiten deiner Läden und schreibt die Preise in deinen Tresor (Ordner „Preise“). Das passiert nur, wenn du auf „Preise holen“ tippst.",
  fetchConfirmHosts: "Angefragte Seiten",
  fetchConfirmSent:
    "Gesendet wird nur die Adresse der Seite: bei Penny Region und Woche, bei Kaufland die Markt-Nummer, bei Globus Markt und der Name einer Zutat, bei Aldi Nord nichts davon. Keine Cookies, keine Konten.",
  fetchConfirmSize:
    "Datenmenge (gelesene Seiten, ohne Kompression): Angebote etwa 1–4 MB je Laden und Woche, Normalpreise etwa 0,2–2 MB je Laden, bei vielen Artikeln auf der Liste etwa 12 MB je Laden; bei mehreren Läden zählt es zusammen. Bei Penny wird die Marktliste (etwa 4 MB) gelesen, wenn der Penny-Laden geholt wird und seine Region für diese Woche noch nicht bestätigt ist, also höchstens einmal pro Woche und Penny-Laden. Im Mobilnetz zählt das mit.",
  fetchConfirmYes: "Verstanden, Preise holen",
  fetchConfirmNo: "Nicht jetzt",
};
