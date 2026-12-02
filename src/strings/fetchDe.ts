// German strings of the summary of a price fetch (#238, ADR 0012); added to src/strings/de.ts by src/i18n.ts.
export const fetchDe = {
  fetchOfferN: "{n} Angebote",
  fetchOffer1: "1 Angebot",
  fetchRegularN: "{n} Normalpreise",
  fetchRegular1: "1 Normalpreis",
  fetchNothingNew: "nichts Neues",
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
  fetchStepDone: "fertig",
  fetchSummaryTitle: "Zuletzt geholt",
  fetchNone: "Noch keine Preise geholt. Ein Tipp holt Angebote und Normalpreise für deine Läden.",
  fetchStale: "Angebote vom {from}–{until} · neue Woche seit {day}",
  fetchStaleNoWeek: "Angebote sind nicht mehr aktuell",
  fetchNoFetchable:
    "Bei den Läden mit Kette fehlt noch ein Markt, oder Better Cooking kennt die Kette nicht. Die Preise dort kommen von Hand.",
  fetchMissingFor: "Noch keine Preise für {stores}",
  fetchNoChain: "Gib einem Laden unter „Läden & Preise“ eine Kette, dann kann Better Cooking seine Preise holen.",
  fetchConfirmTitle: "Preise aus dem Netz holen?",
  fetchConfirmIntro:
    "Better Cooking liest die öffentlichen Angebotsseiten deiner Läden und schreibt die Preise in deinen Tresor (Ordner „Preise“). Das passiert nur, wenn du auf „Preise holen“ tippst.",
  fetchConfirmHosts: "Angefragte Seiten",
  fetchConfirmSent:
    "Gesendet wird nur die Adresse der Seite: bei Penny Region und Woche, bei Kaufland die Markt-Nummer, bei Globus Markt und der Name einer Zutat, bei Aldi Nord nichts davon. Keine Cookies, keine Konten.",
  fetchConfirmSize:
    "Datenmenge (gelesene Seiten, ohne Kompression): Angebote etwa 1–4 MB je Laden und Woche, Normalpreise etwa 0,2–2 MB je Laden, höchstens etwa 12 MB je Tipp. Im Mobilnetz zählt das mit.",
  fetchConfirmYes: "Verstanden, Preise holen",
  fetchConfirmNo: "Nicht jetzt",
};
