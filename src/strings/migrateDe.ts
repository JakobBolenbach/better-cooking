// Deutsche Texte der Umstellung auf Preise je Kette (#327, ADR 0012 D15); von src/i18n.ts zu src/strings/de.ts gemischt.
export const migrateDe = {
  migrateBanner:
    "Die Preise kommen jetzt je Kette, nicht je Laden. Deine bisherigen Läden und Preisnotizen müssen dafür einmal umgestellt werden. Bis dahin erscheinen die geholten Preise der alten Notizen nicht im Plan.",
  migrateButton: "Auf Preise je Kette umstellen",
  migrateTitle: "Auf Preise je Kette umstellen",
  migrateIntro:
    "Das ändert sich. Nichts wird zusammengelegt oder gelöscht, ohne dass es hier steht; die alten Notizen kommen erst in den Papierkorb, wenn die neue Notiz geschrieben und gelesen ist.",
  migrateStopsHead: "Filialen, die in die Filialtabelle kommen",
  migrateStop: "{name} ({chain}, {id}, Nutzen: {use})",
  migrateStopNoId: "{name} ({chain}, ohne Marktnummer, Nutzen: {use})",
  migrateStopsKept: "Schon in der Tabelle, keine zweite Zeile: {names}",
  migrateStopsAliased:
    "Der Name bleibt als Zeile ohne Marktnummer in der Tabelle, damit Preise und Wahlen mit diesem Namen weiter für die Kette gelten: {names}",
  migrateStopsAuto:
    "Ohne Marktnummer und ohne Koordinaten (Nutzen: auto) zählt eine Zeile nicht als Ziel: die Kette wird dafür nicht geholt und nicht geplant, bis unter „Wo kaufst du ein?“ ein Laden der Kette mit Koordinaten gefunden ist: {names}",
  migrateSectionsHead: "Abschnitte im Läden-Notizbuch",
  migrateSectionGone: "„{name}“ entfällt, es stand nur Kette, Markt, Region und Preise darin.",
  migrateSectionKept: "„{name}“ bleibt mit seinen übrigen Zeilen; Kette, Markt, Region und Preise entfallen.",
  migrateUnconverted: "Bleibt unverändert, es steht keine Kette dabei: {names}",
  migrateNotesHead: "Preisnotizen",
  migrateMerge: "{chain}: {sources} werden zu {target}.",
  migrateInPlace: "{chain}: {target} wird an Ort und Stelle umgeschrieben und nicht in den Papierkorb gelegt.",
  migrateTrash: "In den Papierkorb, nachdem {target} geschrieben ist: {paths}",
  migrateRetry: "Noch im Ordner von einer früheren Umstellung, wird erneut in den Papierkorb gelegt: {paths}",
  migrateDamaged:
    "{path} ist beschädigt ({problem}): {n} Preise werden gerettet, Angebote und gemerkte Fehlschläge dieser Notiz nicht.",
  migrateRegions: "{chain}: die Region von {n} Märkten kommt in die Kopfzeile der Notiz.",
  migrateDropped: "{chain}: {n} Zeilen passen nicht mehr in die Notiz (mehr als {max}); die ältesten Preise entfallen.",
  migrateBlocked:
    "{chain}: {path} gehört nicht dem Plugin und bleibt unangetastet. Bitte umbenennen oder verschieben und dann erneut umstellen.",
  migrateBlockedDamaged:
    "{chain}: {path} ist eine Notiz von Better Cooking, die sich nicht lesen lässt. Bitte reparieren oder wegschieben, damit eine neue geschrieben werden kann, und dann erneut umstellen.",
  migrateUnassigned: "Keiner Kette zuzuordnen, bleibt unangetastet: {paths}",
  migrateConflictsHead: "Widersprüchliche Produktwahlen",
  migrateConflict: "{item} · {product} bei {chain}: {says}. Die spätere Zeile gilt.",
  migrateKeptHead: "Bleibt, wie es ist",
  migrateReadAsChain:
    "{prices} Preise im Preisbuch und {choices} Produktwahlen nennen einen Laden einer Kette. Sie bleiben stehen und gelten für die Kette.",
  migrateGo: "Jetzt umstellen",
  migrateCancel: "Abbrechen",
  migrateRunning: "Stelle um …",
  migrateDone: "Umgestellt: {stops} Filialen, {merged} Preisnotizen geschrieben, {trashed} alte Notizen im Papierkorb.",
  migrateDoneLeft: "Noch im Ordner geblieben (sie blocken nichts): {paths}",
  migrateDoneFailed: "Nicht umgestellt, die alten Notizen sind unverändert: {chains}",
  migrateChanged:
    "Die Notizen haben sich seit der Anzeige geändert (Sync oder ein anderes Gerät). Es wurde nichts weiter geändert; bitte prüfe die Liste und stelle erneut um.",
  migrateRetryHint: "Noch im Ordner, nicht im Papierkorb ({n} alte Notizen). Sie blocken nichts.",
  migrateRetryButton: "Erneut versuchen",
  migrateDoneWaiting:
    "Das Läden-Notizbuch wurde noch nicht geändert, damit keine Region verloren geht. Bitte noch einmal umstellen.",
  migrateDoneWaitingFor:
    "Das Läden-Notizbuch wurde noch nicht geändert, damit keine Region verloren geht. Es wartet auf die Preisnotiz von: {chains}. Bitte diese Notiz in Ordnung bringen (siehe die Liste vor dem Umstellen) und dann erneut umstellen.",
  migrateDoneStores: "Das Läden-Notizbuch konnte nicht geändert werden.",
  migrateProblemFormat: "kein lesbarer Kopf",
  migrateProblemForeign: "keine Notiz des Plugins",
  migrateProblemHeader: "Kopfzeilen nicht lesbar",
  migrateProblemSections: "Abschnitte fehlen oder doppelt",
  migrateProblemTable: "Tabelle nicht lesbar",
  migrateProblemRow: "eine Zeile nicht lesbar",
  migrateProblemIds: "doppelte Kennungen",
  migrateProblemCounts: "Zeilenzahl stimmt nicht",
  migrateProblemWeek: "Angebot außerhalb der Woche",
  migrateProblemSize: "zu viele Zeilen",
  migratePlanFailed: "Die Umstellung konnte nicht geprüft werden.",
} as const;
