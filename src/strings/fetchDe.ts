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
  fetchMarketSearch:
    "{name}: der Markt antwortet nicht mehr. Die bisherigen Preise bleiben. Suche den Markt unter „Wo kaufst du ein?“ neu.",
  fetchUnavailable: "{name}: nicht verfügbar (Preise von Hand)",
  fetchThisDevice:
    "{name}: auf diesem Gerät noch nicht verfügbar (Preise von Hand), der Test der Cookies steht für das Handy noch aus",
  fetchNoMarket: "{name}: noch keine Filiale mit der Marktnummer der Kette (Suche unter „Wo kaufst du ein?“)",
  fetchMarketGone: "{name}: die Märkte sind nicht mehr gelistet, übersprungen",
  fetchForeign: "{name}: {note} gehört nicht dem Plugin und bleibt unverändert; bitte umbenennen oder verschieben.",
  fetchNational: "Lidl-Region unbekannt, nationaler Prospekt",
  fetchMigrate: "{name}: Bitte erst auf Preise je Kette umstellen (Läden & Preise)",
  fetchCancelled: "{name}: abgebrochen",
  fetchNothingToAsk: "{name}: nichts zu fragen, jeder Artikel hat einen Preis",
  fetchButton: "Preise holen",
  fetchAgain: "Erneut holen",
  fetchAgainHint: "Holt alles noch einmal, auch was frisch ist.",
  fetchMore: "Weitere Aktionen zum Preise holen",
  fetchCancel: "Abbrechen",
  fetchStarting: "Ein Abruf startet gerade … einen Moment.",
  fetchSearchOn: "Läden werden gesucht … Preise holen geht danach.",
  fetchRunning: "Preise werden geholt …",
  fetchStepWaiting: "wartet",
  fetchStepOffers: "Angebote …",
  fetchStepRegular: "Normalpreise …",
  fetchStepFlyer: "Prospekt wird geladen …",
  fetchStepReading: "Prospekt wird gelesen …",
  fetchStepLate: "Der Download dauert länger als 180 s und läuft weiter …",
  fetchSeconds: "{n} s",
  fetchStepDone: "fertig",
  fetchReqOf: "{n} von {total} Anfragen",
  fetchReqOne: "1 Anfrage",
  fetchReqMany: "{n} Anfragen",
  fetchLeftS: "noch etwa {n} s",
  fetchLeftMin: "noch etwa {n} min",
  fetchChainsDone: "{done} von {all} Ketten fertig",
  fetchLargeLine:
    "Lidl-Angebote stehen im Wochenprospekt (PDF, ca. 70 bis 85 MB, je nach Region). Ein Tipp liest zuerst, wie groß er ist; geladen wird erst nach deiner Bestätigung, nie von selbst.",
  fetchLargeButton: "Lidl-Prospekt holen",
  fetchLargeTitle: "Lidl-Prospekt laden?",
  fetchLargeText:
    "Der Prospekt ist eine PDF-Datei von {mb} MB. Better Cooking lädt sie, liest die Angebote und wirft die Datei sofort weg; sie wird nirgends gespeichert. Eine angekommene Prospektdatei wird am selben Tag nicht noch einmal geladen; nur eine Übertragung, die ohne die Datei endete, wird einmal wiederholt (bis zu 2 Downloads am Tag). „Prospekt neu laden“ holt ihn an einem späteren Tag noch einmal.",
  fetchLargeDataDesktop:
    "Am besten im WLAN: Mit mobilen Daten kann das viel Datenvolumen verbrauchen, und „Abbrechen“ beendet nur das Warten, die Übertragung kann im Hintergrund zu Ende laufen.",
  fetchLargeDataMobile:
    "Mit mobilen Daten kann das viel Datenvolumen verbrauchen, und „Abbrechen“ beendet nur das Warten, die Übertragung kann im Hintergrund zu Ende laufen.",
  fetchLargeSent:
    "Gesendet werden nur die Adressen der Seiten, darin die Prospekt-ID und die Angebotsregion deines Ladens (aus seinem Ort abgeleitet), ohne Cookies und ohne weitere Angaben zu dir. Lidl blendet in seinem Prospekt-Betrachter den Download-Knopf aus; die Adresse der Datei ist trotzdem öffentlich.",
  fetchLargeYes: "Ja, Prospekt laden",
  fetchLargeAgain: "Prospekt neu laden",
  fetchLargeAgainHint:
    "Der Prospekt dieser Woche wurde gelesen, es ließen sich aber keine brauchbaren Angebote übernehmen. Neu laden holt ihn noch einmal; eine angekommene Datei wird am selben Tag nicht noch einmal geladen, eine Übertragung ohne Datei darf einmal wiederholt werden.",
  fetchLargeCurrent: "Der Prospekt dieser Woche ist schon gelesen.",
  fetchLargeToday: "Der Lidl-Prospekt ist für heute erledigt. Morgen ist ein neuer Versuch möglich.",
  fetchLargeMemory: "Braucht viel Arbeitsspeicher (etwa 0,5 GB). Am Computer zuverlässiger. Im WLAN laden.",
  fetchLargeSizing: "Die Größe des Prospekts wird gelesen …",
  fetchLargeSizeNone: "Lidl listet für heute keinen Prospekt. Es wird nichts geladen.",
  fetchLargeSizeUnsized: "Lidl nennt nicht, wie groß der Prospekt ist, deshalb wird er nicht geladen.",
  fetchLargeSizeTooLarge: "Der Prospekt liegt über dem Größenlimit (100 MB), deshalb wird er nicht geladen.",
  fetchLargeSizeUnreadable:
    "Die Daten des Prospekts ließen sich nicht lesen (die Seite hat sich vielleicht geändert). Es wird nichts geladen.",
  fetchLargeSizeError:
    "Die Größe des Prospekts ließ sich nicht lesen (keine Verbindung, oder Lidl hat abgelehnt). Es wird nichts geladen.",
  fetchLargeSizeBusy:
    "Ein anderer Download oder eine Suche läuft noch, bitte warten. Darauf wird nichts Zweites gestartet.",
  fetchLargeMigrate:
    "Bitte erst auf Preise je Kette umstellen (Läden & Preise). Bis dahin wird nichts angefragt und nichts geladen.",
  fetchLargeClose: "Schließen",
  fetchLargeSecondTry:
    "Ein Versuch heute endete ohne die Datei. Dieser Tipp darf sie noch einmal laden: bis zu 2 Downloads heute, nie zwei gleichzeitig.",
  fetchLargeReadBefore:
    "{name}: Der Prospekt dieser Woche wurde schon gelesen und lieferte keine brauchbaren Angebote, deshalb wird er nicht bei jedem Tipp neu geladen. „Prospekt neu laden“ holt ihn noch einmal.",
  fetchLargeUnusable:
    "{name}: Der Prospekt wurde gelesen, aber es ließen sich nicht genug Angebote übernehmen (ein Prospekt anderer Art, oder das Layout hat sich geändert); es wurde nichts geändert. „Prospekt neu laden“ holt ihn noch einmal.",
  fetchLargeSecond:
    "{name}: Der Prospekt einer anderen Region wurde in diesem Lauf gelesen; der Prospekt für diesen Laden folgt beim nächsten Tipp.",
  fetchLargeBusy:
    "{name}: Der erste Download läuft noch, bitte warten. Darauf wird nichts Zweites gestartet; ist er zu Ende, ist ein neuer Tipp erlaubt.",
  fetchLargeFlyerChanged:
    "{name}: Jetzt ist ein anderer Prospekt gelistet als der in der Frage genannte, deshalb wurde nichts geladen. Tippe noch einmal auf den Prospekt-Knopf, um seine Größe zu sehen.",
  fetchLargeNoFlyer:
    "{name}: Lidl listet für heute keinen Prospekt, deshalb wurde nichts geändert. Versuch es später noch einmal.",
  fetchLargeSpentBody:
    "{name}: Die Prospektdatei ist heute schon angekommen (auch eine, die erst kam, als der Lauf nicht mehr wartete; ihre Angebote wurden nicht übernommen), deshalb wird sie heute nicht noch einmal geladen. Morgen ist ein neuer Tipp möglich.",
  fetchLargeSpentRefused:
    "{name}: Der Server von Lidl hat den Download abgelehnt. Heute wird nicht noch einmal gefragt; morgen ist ein neuer Tipp möglich.",
  fetchLargeSpentTooLarge:
    "{name}: Die Prospektdatei liegt über dem Größenlimit. Heute wird nicht noch einmal gefragt; morgen ist ein neuer Tipp möglich.",
  fetchLargeSpentTwice:
    "{name}: Die Verbindung brach beim Laden des Prospekts zweimal ab. Heute wird nicht noch einmal gefragt; morgen ist ein neuer Tipp möglich.",
  fetchSummaryTitle: "Zuletzt geholt",
  fetchNone: "Noch keine Preise geholt. Ein Tipp holt Angebote und Normalpreise für deine Läden.",
  fetchStale: "Angebote vom {from}–{until} · neue Woche seit {day}",
  fetchStaleNoWeek: "Angebote sind nicht mehr aktuell",
  fetchNoFetchable:
    "Bei den Ketten fehlt noch eine Filiale mit der Marktnummer der Kette (Suche unter „Wo kaufst du ein?“), oder Better Cooking kennt die Kette nicht. Die Preise dort kommen von Hand.",
  fetchUnlistedFor:
    "{stores}: die Märkte stehen nicht mehr in der Marktliste der Kette (nach 7 Tagen oder mit „Erneut holen“ wird wieder nachgesehen). Bitte unter „Wo kaufst du ein?“ nach Läden in deiner Nähe suchen und eine Filiale der Kette übernehmen.",
  fetchIdleFor:
    "{stores}: es ist kein Ort zum Messen angegeben, deshalb werden keine Preise geholt und nichts geplant. Gib deinen Ort an.",
  fetchIdlePlace: "Gib deinen Ort an",
  fetchIdleRows:
    "{stores}: die Zeile steht auf „auto“, hat aber keine Koordinaten, deshalb lässt sich die Entfernung nicht messen und nichts wird geholt oder geplant. Bitte den Laden unter „Wo kaufst du ein?“ neu suchen und übernehmen.",
  fetchPausedFor: "Vorerst nicht automatisch geholt (bis zum Tag in Klammern): {stores}",
  fetchMissingFor: "Noch keine Preise für {stores}",
  fetchDamagedFor: "Die Preise für {stores} sind beschädigt, „Preise holen“ schreibt sie neu.",
  fetchNoChain:
    "Better Cooking holt Preise je Kette. Gib unter „Wo kaufst du ein?“ deinen Ort an und suche Läden in deiner Nähe, dann weiß Better Cooking, welche Ketten in Frage kommen.",
  fetchConfirmTitle: "Preise aus dem Netz holen?",
  fetchConfirmIntro:
    "Better Cooking liest die öffentlichen Angebotsseiten deiner Läden und schreibt die Preise in deinen Tresor (Ordner „Preise“). Das passiert, wenn du auf „Preise holen“ tippst, und, wenn du unten das Häkchen setzt, auch, wenn du den Einkaufsplan öffnest.",
  fetchConfirmHosts: "Angefragte Seiten",
  fetchConfirmSent:
    "Gesendet wird nur die Adresse der Seite: bei Penny Region und Woche, bei Kaufland die Markt-Nummer, bei Globus Markt und der Name einer Zutat, bei Fristo die Marktseite, bei EDEKA die Angebotsseite deines Marktes, bei REWE die Nummer deines Marktes und der Name einer Zutat je Anfrage, und für die Normalpreise von Aldi Nord und Aldi Süd (nur einer Kette, die du nutzt) die Adressen von Produktseiten, an denen man die Zutaten deiner Einkaufsliste erkennen kann (nie dein Ort). Keine Cookies, keine Konten.",
  fetchConfirmReference:
    "Für Zutaten, die keine Kette in deinem Plan hat, liest Better Cooking auch die normalen Preise von Aldi Nord (www.aldi-nord.de), selbst wenn kein Aldi-Nord-Laden in deiner Nähe ist. Gesendet werden nur die Adressen von Produktseiten, an denen man die Zutaten deiner Einkaufsliste erkennen kann, und deine IP-Adresse; dein Ort wird nicht gesendet. Ohne das Häkchen darunter geht keine Anfrage dorthin.",
  fetchConfirmReferenceBack:
    "Für Zutaten, die keine Kette in deinem Plan hat, liest Better Cooking auch die normalen Preise von Aldi Nord (www.aldi-nord.de), selbst wenn kein Aldi-Nord-Laden in deiner Nähe ist. Gesendet werden nur die Adressen von Produktseiten, an denen man die Zutaten deiner Einkaufsliste erkennen kann, und deine IP-Adresse; dein Ort wird nicht gesendet. „Richtpreise erlauben“ speichert nur deine Antwort auf diesem Gerät; es startet kein Abruf. Bis dahin geht keine Anfrage dorthin.",
  fetchReferenceBox: "Aldi Nord (www.aldi-nord.de) nach Richtpreisen fragen",
  fetchReferenceTitle: "Richtpreise von Aldi Nord?",
  fetchReferenceNo: "Keine Richtpreise",
  fetchReferenceAgain: "Richtpreise von Aldi Nord erlauben",
  fetchReferenceAllow: "Richtpreise erlauben",
  fetchReferenceCancel: "Abbrechen",
  fetchConfirmSize:
    "Datenmenge (gelesene Seiten, ohne Kompression): Angebote etwa 1–4 MB je Kette und Woche, Normalpreise etwa 0,2–2 MB je Kette, bei vielen Artikeln auf der Liste etwa 12 MB je Kette; bei mehreren Ketten zählt es zusammen. Bei Penny wird die Marktliste (etwa 4 MB) gelesen, wenn Pennys Angebote fällig sind und die Region seines Marktes für diese Woche noch nicht feststeht (einmal pro Lauf; danach gilt die Region für die Woche). Aldi Süd: seine Sitemap (etwa 0,84 MB, einmal am Tag und Start von Obsidian) und jede Produktseite (etwa 0,85 MB, meist eine je Artikel der Liste, höchstens zwei je Kandidatenliste, also bis zu vier bis sechs für einen Artikel, zu dem nichts passt) zählen mit, ein Lauf für viele Artikel erreicht das Budget von 12 MB (automatisch 4 MB am Tag: die Sitemap und etwa 3 Seiten) nach etwa 13 Seiten und macht beim nächsten Versuch weiter. Im Mobilnetz zählt das mit.",
  fetchAutoBox: "Preise automatisch holen, wenn ich den Einkaufsplan öffne und sie älter als 1 Tag sind",
  fetchAutoWhat:
    "Dann geholt: die Angebote dieser Woche, wenn die Angebotswoche seit dem letzten Holen gewechselt hat (je Kette), und Normalpreise für Artikel der Liste, deren Normalpreis älter als 30 Tage ist oder fehlt. „Älter als 1 Tag“ ist die Grenze der Versuche, nicht der Frische: eine Kette wird höchstens einmal am Tag gefragt, und nur wenn etwas fällig ist. Nie beim Start, nie nach einem Zeitplan, nie im Hintergrund und nicht, solange das Gerät offline ist. Nach einer Ablehnung oder einer geänderten Seite wird eine Kette 7 Tage lang nicht automatisch gefragt.",
  fetchAutoSize:
    "Datenmenge: Angebote etwa 1–4 MB je Kette und Woche; Normalpreise im Normalfall etwa 0,2–2 MB je Kette und Tag (Aldi Süd: 3–4 MB, seine Seiten sind groß), höchstens etwa 4 MB je Kette und Tag; im ungünstigsten Fall etwa 120 MB im Monat für eine Kette wie Aldi Nord oder Globus. Bei Penny kommt die Marktliste (etwa 4 MB) dazu, wenn Angebote fällig sind und die Region des Marktes der Kette für diese Woche nicht feststeht (höchstens einmal am Tag). Im Mobilnetz zählt das mit. Du kannst das Häkchen jederzeit wieder entfernen, es gilt nur für dieses Gerät.",
  fetchAutoSwitch: "Preise automatisch holen, wenn ich den Einkaufsplan öffne (dieses Gerät)",
  fetchAutoSwitchHint: "Höchstens einmal am Tag je Kette, nur wenn etwas fällig ist.",
  setFetchAuto: "Preise holen, wenn ich den Einkaufsplan öffne",
  briefFetchAuto: "Preise von selbst holen, wenn du den Plan öffnest und sie älter als ein Tag sind. Nur dieses Gerät.",
  setFetchAutoDesc:
    "Sobald bei einer Kette etwas fällig ist, höchstens ein Versuch am Tag je Kette, nie beim Start oder im Hintergrund und nicht, solange das Gerät offline ist. Es wirkt erst, nachdem du den Hinweis bei „Preise holen“ bestätigt hast. Solange du nicht gewählt hast, fragt der Hinweis mit angehaktem Kästchen; ein von dir gewähltes „Aus“ bleibt aus. Gilt nur für dieses Gerät, wird nicht synchronisiert.",
  fetchAutoOn: "An",
  fetchAutoOff: "Aus",
  fetchConfirmYes: "Verstanden, Preise holen",
  fetchConfirmNo: "Nicht jetzt",
};
