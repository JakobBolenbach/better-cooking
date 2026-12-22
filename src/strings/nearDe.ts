// German strings of "Where do you shop?" on the page "Stores & prices" and of the minimum-input hint (#330, ADR 0012 D2 to D7); added to src/strings/de.ts by src/i18n.ts.
export const nearDe = {
  nearOther: "Anderer Laden (Preise von Hand)",
  nearTitle: "Wo kaufst du ein?",
  nearIntro:
    "Gib eine PLZ oder einen Ort und einen Umkreis an. Better Cooking sucht dann die Läden in der Nähe und nimmt sie als Stationen für deinen Einkauf. Die Preise gelten je Kette.",
  nearPlaceLabel: "PLZ oder Ort",
  nearPlaceHint:
    "Zum Beispiel 50667 Köln. „Ort suchen“ schickt deinen Text und deine IP-Adresse an Photon (komoot, OpenStreetMap-Daten). Gespeichert wird nur der Ort auf etwa 1 km genau, nie eine Straße.",
  nearLookup: "Ort suchen",
  nearLookingUp: "Suche den Ort …",
  nearPick: "Wähle deinen Ort:",
  nearPlaceNone: "Diesen Ort kenne ich nicht. Prüfe die Schreibweise oder gib die PLZ an.",
  nearPlaceFailed: "Die Ortssuche (Photon) ist gerade nicht erreichbar: {why}.",
  nearPlaceOffline:
    "Ohne Verbindung: Näherung aus Läden, die in dieser Sitzung schon gelesen wurden (Mitte der PLZ, nicht der Ort selbst). Prüfe, ob sie passt.",
  nearPlaceBusy: "Es läuft gerade ein anderer Abruf. Danach kannst du den Ort suchen.",
  nearPlaceNeedText: "Gib eine PLZ oder einen Ort ein.",
  nearPlaceSet: "Dein Ort: {text}",
  nearPlaceNotSet: "Noch kein Ort gewählt.",
  nearPlaceSaveFailed: "Der Ort konnte nicht in die Läden-Notiz geschrieben werden.",
  nearPlaceInvalid:
    "Ort, Position oder Umkreis in der Läden-Notiz lassen sich nicht lesen und werden nicht benutzt. Wähle sie hier neu, dann werden sie überschrieben.",
  nearRadius: "Umkreis",
  nearRadiusChip: "{km} km",
  nearRadiusNote: "Luftlinie. Die Fahrzeit rechnet mit dem 1,3-fachen der Strecke.",
  nearOwnZipMissing:
    "REWE ist angekreuzt, aber dein Ort hat keine PLZ. Gib die PLZ in die Ortszeile ein und tippe auf „Ort suchen“.",
  nearNoteSentRewe: "Die Suche schickt deine PLZ und deine IP-Adresse an www.rewe.de, eine Anfrage je Suche.",
  nearNoteFetchRewe:
    "Gefundene Märkte nutzt der Preisabruf, auch der automatische: er schickt die Nummer des Marktes und den Namen jedes Artikels deiner Liste an www.rewe.de.",
  nearNoteRiskRewe: "REWE hat nicht zugestimmt. Du fragst auf eigenes Risiko.",
  nearNoteSentEdeka:
    "Die Suche schickt deine PLZ (sonst deinen Ort) und deine IP-Adresse an www.edeka.de, eine Anfrage je Suche.",
  nearNoteFetchEdeka:
    "Gefundene Märkte nutzt der Preisabruf, auch der automatische: er liest die Angebotsseite des Marktes von www.edeka.de.",
  nearNoteRiskEdeka:
    "EDEKAs Nutzungsbedingungen verbieten das automatische Lesen und Speichern. Du tust es auf eigenes Risiko.",
  nearNoteSentBoth:
    "Die Suche schickt deine PLZ (für EDEKA sonst deinen Ort) und deine IP-Adresse an www.rewe.de und www.edeka.de, eine Anfrage je Kette und Suche.",
  nearNoteFetchBoth:
    "Gefundene Märkte nutzt der Preisabruf, auch der automatische: bei REWE schickt er die Nummer des Marktes und den Namen jedes Artikels deiner Liste an www.rewe.de, bei EDEKA liest er die Angebotsseite des Marktes von www.edeka.de.",
  nearNoteRiskBoth:
    "REWE hat nicht zugestimmt, und EDEKAs Nutzungsbedingungen verbieten das automatische Lesen und Speichern. Du tust es auf eigenes Risiko.",
  nearChains: "Ketten, die durchsucht werden",
  nearNotSearched: "Nicht durchsuchbar",
  nearWhyTerms: "Die Nutzungsbedingungen verbieten das automatische Lesen.",
  nearWhyBot: "Der Bot-Schutz der Seite lässt das nicht zu; das umgehen wir nicht.",
  nearWhyNoPrices: "Die Preise stehen nicht im einfachen Seitentext.",
  nearSearch: "Läden in der Nähe suchen",
  nearCancel: "Abbrechen",
  nearNeedPlace: "Wähle zuerst deinen Ort.",
  nearNeedChain: "Kreuze mindestens eine Kette an.",
  nearAsking: "Suche bei {chain} …",
  nearFetching: "Preise werden gerade geholt. Danach kannst du suchen.",
  nearSearchOn: "Läden werden gesucht … Danach kannst du suchen.",
  nearNoticeTitle: "Vor der ersten Suche",
  nearNoticeIntro:
    "Die Suche lädt die Filiallisten der angekreuzten Ketten. Für Kaufland, Lidl und Globus liest sie außerdem die Listen von Penny, Aldi Nord und Fristo als Ortsindex, auch wenn du diese nicht angekreuzt hast. Welche Läden in deinem Umkreis liegen, rechnet dein Gerät. Sie startet nur, wenn du auf „Läden in der Nähe suchen“ tippst.",
  nearNoticeHosts: "Diese Server werden gefragt:",
  nearNoticeSent:
    "Deine Koordinaten gehen an keine Kette, aber die folgenden Abrufe hängen von ihnen ab: Kaufland sieht, welche Dateien von Orten in deiner Nähe gelesen werden, Lidl die Namen von bis zu drei Orten. Photon bekommt die Adressen der Globus-Märkte im Umkreis, Overpass (für Aldi Süd) deinen Ort auf 2 Dezimalen und den Umkreis, beide mit deiner IP-Adresse.",
  nearNoticeSize:
    "Gelesen werden bis zu etwa 10 MB (Penny etwa 4 MB, Aldi Nord etwa 1,8 MB, Fristo etwa 140 KB), mit mindestens einer Sekunde Pause je Server. Gefundene Läden stehen danach in deiner Läden-Notiz, die Listen selbst werden nicht gespeichert.",
  nearNoticeYes: "Verstanden, Läden suchen",
  nearNoticeNo: "Nicht jetzt",
  nearResultTitle: "Ergebnis der Suche",
  nearFound: "{n} gefunden",
  nearFoundCut: "{n} im Umkreis, die nächsten {kept} gespeichert",
  nearNone: "Keine Filiale im Umkreis.",
  nearNoneIncomplete: "Keine gefunden, aber die Suche war nicht vollständig.",
  nearNordSued: "Aldi Nord hat hier keine Filialen, hier ist Aldi Süd.",
  nearNordNone: "Keine Aldi-Nord-Filiale im Umkreis.",
  nearFailed: "Nicht durchsucht.",
  nearFailBlocked: "Die Seite lehnt die Anfrage ab.",
  nearFailChanged: "Die Seite hat sich geändert, ein Update ist nötig.",
  nearFailOffline: "Keine Verbindung.",
  nearFailServer: "Der Dienst ist gestört oder überlastet.",
  nearFailServerOsm:
    "OpenStreetMap ist oft ausgelastet. Versuch es später noch einmal oder trag die Kette mit „Kette trotzdem hinzufügen“ ein.",
  nearFailTimeout: "Zeitüberschreitung.",
  nearFailLimit: "Die Anfragegrenze der Suche ist erreicht.",
  nearFailCancelled: "Abgebrochen.",
  nearFailNoPostcode:
    "Es fehlt die PLZ deines Ortes. Gib sie in die Ortszeile ein, tippe auf „Ort suchen“ und such noch einmal.",
  nearFailError: "Etwas ist schiefgelaufen.",
  nearHintTownsOnly: "Nur Orte mit bekannter Position wurden durchsucht, es können Läden fehlen.",
  nearHintCapped: "Nicht alle Orte wurden gelesen (Obergrenze), die nächsten zuerst.",
  nearHintReach: "Der Umkreis ist größer als das Gebiet der Ortsdaten (etwa 22 km um einen Ort).",
  nearHintCut: "Die Suche wurde vorzeitig beendet, es können Läden fehlen.",
  nearHintIndexGaps: "Eine Ortsliste fehlte, es können Orte fehlen.",
  nearHintBestEffort: "Nach bestem Wissen aus OpenStreetMap, es können Läden fehlen.",
  nearHintPostcodeOnly:
    "Gelesen wurden nur die Märkte, die die Kette zu deiner PLZ nennt, es können Märkte im Umkreis fehlen.",
  nearHintPinsMissing: "{n} Märkte ohne Position, sie fehlen in der Liste.",
  nearMerge: "Neu: {added}, entfernt: {removed}, behalten: {kept}.",
  nearMergeFilled: "{n} Zeilen um Position oder Adresse ergänzt.",
  nearMergeOutside:
    "{n} Läden liegen außerhalb des Umkreises und bleiben in der Notiz, weil du sie so gesetzt hast. Die Liste zeigt sie mit dem Hinweis dazu.",
  nearMergeFailedPruned: "Filialen unverändert, außer Läden früherer Orte, weil die Suche fehlschlug: {chains}.",
  nearMergeFailed: "Filialen unverändert, weil die Suche fehlschlug: {chains}.",
  nearStatusBusy: "Es läuft gerade ein anderer Abruf. Danach kannst du suchen.",
  nearStatusCancelled: "Abgebrochen, in der Läden-Notiz wurde nichts geändert.",
  nearStatusInvalid: "Der Ort liegt außerhalb von Deutschland oder der Umkreis ist nicht erlaubt.",
  nearStatusWriteFailed: "Die Läden-Notiz konnte nicht geschrieben werden.",
  nearAddAnyway: "Kette trotzdem hinzufügen",
  nearAddAnywayLabel: "{chain} trotzdem hinzufügen",
  nearAddedAnyway: "✓ eingetragen, nicht auf der Route",
  nearAddClash: "Diese Kette steht schon in der Liste, es wurde nichts geschrieben.",
  nearAddedDone: "{chain} eingetragen, nicht auf der Route.",
  nearEditChanged:
    "Die Notiz hat sich inzwischen geändert, deshalb wurde nichts geschrieben. Die Liste zeigt jetzt den aktuellen Stand, tippe bitte noch einmal.",
  nearEditFailed:
    "Die Notiz konnte nicht geschrieben werden. Prüfe, ob sie schreibgeschützt ist, und versuche es noch einmal.",
  nearStopsTitle: "Läden für deine Route",
  nearStopsEmpty: "Noch keine Läden. Such oben in der Nähe oder füge eine Kette hinzu.",
  nearStopsInvalid:
    "{n} Zeilen der Läden-Tabelle sind nicht lesbar und werden nicht benutzt. Du findest sie in der Notiz.",
  nearStopKm: "{km} km Luftlinie",
  nearNoneShown: "Keine Läden im Umkreis. Such oben mit „{search}“.",
  nearLidlRegion:
    "Die Region der Lidl-Filiale ist unbekannt, deshalb gilt der nationale Prospekt. Liegt die Filiale in deinem Umkreis, führe „{search}“ mit Lidl noch einmal aus: Danach gilt der Prospekt der Region dieser Filiale.",
  nearNotOnRoute: "nicht auf der Route",
  nearReasonWholeChain: "Gilt für die ganze Kette. Die Fahrt dorthin wird nicht gezählt.",
  nearReasonNoIdMarket: "Ohne Marktnummer holt der Abruf keine Preise. „{search}“ legt Filialen mit Nummer an.",
  nearReasonNoIdAuto: "Zählt erst, wenn du die Zeile auf „ja“ stellst.",
  nearReasonNeedPlace: "Setz zuerst deinen Ort. Dann kann „{search}“ sie holen, wenn die Kette angehakt ist.",
  nearReasonNeedPlaceInside:
    "Setz zuerst deinen Ort. Dann kann „{search}“ sie nur holen, wenn die Kette angehakt ist und der Laden in deinem Umkreis liegt.",
  nearReasonNoPosition: "Position fehlt. Trage die Filiale neu ein oder entferne die Zeile in der Notiz.",
  nearReasonOsmChain:
    "Position fehlt. Die Suche füllt diese Zeile nicht, gefundene Aldi-Süd-Läden kommen als eigene Zeilen dazu.",
  nearReasonNotFound:
    "Bei der letzten Suche nicht gefunden. Prüfe die Id oder entferne die Zeile, wenn der Laden geschlossen ist.",
  nearReasonSearchFills: "Position fehlt. „{search}“ holt sie, wenn die Kette angehakt ist.",
  nearReasonSearchFillsInside:
    "Position fehlt. „{search}“ kann sie nur holen, wenn die Kette angehakt ist und der Laden in deinem Umkreis liegt.",
  nearOutside: "außerhalb des Umkreises",
  nearOutsideGone: "außerhalb des Umkreises, fällt beim nächsten Ortswechsel oder der nächsten Suche weg",
  nearPrunedOne: "1 Laden eines früheren Ortes aus der Notiz entfernt.",
  nearPruned: "{n} Läden früherer Orte aus der Notiz entfernt.",
  nearOutsideSet: "außerhalb des Umkreises · von dir gesetzt",
  nearUse: "nutzen",
  nearUseYes: "ja",
  nearUseNo: "nein",
  nearUseAuto: "auto",
  nearUseLabel: "{name}: nutzen",
  nearUseHelp: "ja: immer, nein: nie, auto: der Einkaufsplan entscheidet.",
  nearLegacy: "aus der Läden-Notiz (Laden-Abschnitt)",
  nearOsmCredit: "Orte und Positionen: © OpenStreetMap contributors",
  nearMapClose: "Karte schließen",
  nearMapHint: "Ein Tipp auf eine Nadel schaltet „nutzen“ zwischen ja und nein um.",
  nearNeeded:
    "Für den Einkaufsplan fehlt noch dein Ort oder ein Laden. Gib eine PLZ oder einen Ort und einen Umkreis an, dann nehmen wir alle passenden Läden in der Nähe, oder wähle Läden aus.",
  nearNeededButton: "Ort und Umkreis angeben",
  edekaNoticeInfo:
    "EDEKAs Nutzungsbedingungen untersagen das automatische Auslesen und Speichern. Mit Bestätigen rufst du die Angebotsseite deines EDEKA-Marktes auf eigene Verantwortung ab.",
  reweNoticeInfo:
    "In REWEs Nutzungsbedingungen haben wir keine Regel zum automatischen Auslesen gefunden, REWE hat aber nicht zugestimmt. Mit Bestätigen fragst du die Produktsuche deines REWE-Marktes auf eigene Verantwortung ab: Die Nummer des Marktes und der Name jedes Artikels deiner Einkaufsliste gehen an REWE, eine Anfrage je Artikel.",
  nearNoteLidl:
    "Lidl: Das Preisholen lädt danach den Wochenprospekt (etwa 70 bis 85 MB je Woche) von endpoints.leaflets.schwarz und assets.leaflets.schwarz; gesendet werden nur die Prospekt-ID und die Angebotsregion deines Ladens. Am Handy und Tablet nur, wenn du auf „Preise holen“ tippst.",
} as const;
