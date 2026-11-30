// German strings of the improvement proposals (ADR 0007, src/improve.ts), merged into the dictionary of src/strings/de.ts.

export const improveDe = {
  refetchPartState: "Import-Status",
  refetchPartTimeline: "Ablauf-Grafik (fehlt in der Notiz)",
  improveWaiting: "Eine verbesserte Fassung ist da. Sie wird auf dem Gerät übernommen, das den Import gestartet hat.",
  improveStale: "Die Verbesserung läuft nicht mehr. Es bleibt bei der ersten Fassung.",
  improveDiscardedElsewhere:
    "Die Verbesserung wurde auf einem anderen Gerät verworfen. Es bleibt bei der ersten Fassung.",
  improveDiscardedNotice:
    "Verbesserung von „{title}“ auf einem anderen Gerät verworfen. Es bleibt bei der ersten Fassung.",
  improveClaimedTitle: "Verbesserung nicht eingearbeitet",
  improveClaimedHint:
    "Ein Rezept trägt die Auftrags-ID dieser Verbesserung, wartet aber nicht auf sie. Sie wird nicht eingearbeitet und nicht als neues Rezept gespeichert. Du kannst sie verwerfen.",
  improveInvalidTitle: "Ungültiger Vorschlag",
  improveInvalidHint:
    "Dateiname und Job-ID stimmen nicht überein oder die ID ist ungültig. Die Datei wurde nicht angewendet.",
  importStateOpen: "noch offen",
  firstVersionSaved: "Erste Fassung von „{title}“ gespeichert. {processor} verbessert sie in ein paar Minuten.",
  firstVersionNoJob:
    "Erste Fassung von „{title}“ gespeichert. {processor} konnte nicht beauftragt werden: {why} Es bleibt bei dieser Fassung.",
  procRunAlways:
    "Liest das Plugin ein Rezept aus dem Beitrag, verbessert {processor} es danach (ein Lauf, der Kontingent oder Kosten verbrauchen kann). Steht das Rezept auf einer verlinkten Rezeptseite, wird diese ohne Lauf gespeichert. Lässt sich der Beitrag nicht lesen, geht er an {processor}.",
  translateFirstVersion:
    "Dieses Rezept wird gerade verbessert. Die Übersetzung zeigt die erste Fassung und ändert sich mit der Verbesserung nicht.",
  improveUnsure:
    "Es ist unklar, ob {processor} den Auftrag bekommen hat: {why} Das Rezept steht auf „offen“. Kommt nichts, kannst du es nach der Wartezeit erneut versuchen.",
  improveCrashed: "Obsidian wurde dabei beendet.",
  improveRetryAsk: "Verbesserung durch {processor} nicht gestartet.",
  improveRetryFailed: "Neuer Versuch gescheitert.",
  improveRetryChanged: "Die Notiz wurde inzwischen geändert, deshalb wurde nichts neu gestartet.",
  viaThen: ", danach {processor}",
  improveNotStarted: "Die Verbesserung wurde nicht gestartet: {why}",
  improvingBadge: "Wird verbessert",
  improvingLine: "{processor} verbessert dieses Rezept gerade. Du kannst es schon nutzen und bearbeiten.",
  improveBanner: "Verbesserte Fassung bereit",
  improveView: "Ansehen",
  improveOtherId: "Eine verbesserte Fassung für dieses Rezept ist bereit. Die Notiz trägt eine andere Auftrags-ID.",
  improveOtherIdWaiting:
    "Eine verbesserte Fassung für dieses Rezept ist angekommen. Sie wartet noch, ob die Notiz ihre Auftrags-ID zurückbekommt (Sync).",
  improveTitle: "Verbesserte Fassung",
  improveIntro:
    "Status, Bewertung, Versuche, eigene Notizen und eigene Abschnitte bleiben, wie sie sind. Mit „Später“ bleibt der Vorschlag erhalten.",
  improveApply: "Übernehmen",
  improveApplying: "Wird übernommen …",
  improved: "Verbessert: {title}",
  refetchUndone: "Änderung zurückgenommen.",
  improvedUndone: "Verbesserung zurückgenommen.",
  improvedUndoStale: "Die Notiz wurde inzwischen geändert, deshalb wurde nichts zurückgenommen.",
  improveFailedNotice: "Verbesserung gescheitert: {why}. Die erste Fassung bleibt.",
  improveFailedNoReason: "kein Grund genannt",
  improveGone: "Die verbesserte Fassung oder das Rezept gibt es nicht mehr.",
  improveChangedMeanwhile: "Die Notiz wurde währenddessen geändert. Die Änderungen werden neu berechnet.",
  improveApplyFailed: "Übernehmen gescheitert: {error}",
  improveOrphansHeading: "Verbesserungen ohne zugeordnetes Rezept",
  improveOrphanTitle: "Rezept nicht gefunden",
  improveOrphanHint: "Zu dieser verbesserten Fassung gibt es kein Rezept mehr in der Sammlung.",
  improveOrphanSave: "Als neues Rezept speichern",
  improveOrphanDiscard: "Verwerfen",
  improveOrphanSaved: "Gespeichert: {title}",
  improveOrphanDiscarded: "Verbesserung verworfen.",
  improveSyncingTitle: "Wartet seit {since}, höchstens bis {until}",
  improveSyncingHint:
    "Die Notiz zu dieser verbesserten Fassung ist hier noch nicht angekommen, vermutlich weil ein anderes Gerät noch nicht synchronisiert hat. Verwerfen entfernt den Vorschlag auf allen Geräten, auch auf dem, das ihn erwartet.",
  improveDivergedTitle: "Verbesserung für „{title}“",
  improveDivergedHint:
    "Die Notiz trägt eine andere Auftrags-ID, vermutlich weil eine Synchronisierung die Änderung überschrieben hat. Du kannst die Verbesserung ansehen und übernehmen. Verwerfen entfernt den Vorschlag auf allen Geräten.",
  improveSyncingTitleLong: "Wartet seit {since}",
  improveSyncingHintHere:
    "Dieses Gerät hat die Verbesserung gestartet, aber die Notiz trägt die Auftrags-ID noch nicht. Vermutlich hat eine Synchronisierung die Änderung überschrieben oder sie ist noch nicht angekommen. Verwerfen entfernt den Vorschlag auf allen Geräten.",
  improveDivergedHintNoJob:
    "Die Notiz trägt keine Auftrags-ID mehr, vermutlich weil eine Synchronisierung die Änderung überschrieben hat. Du kannst die Verbesserung ansehen und übernehmen. Verwerfen entfernt den Vorschlag auf allen Geräten.",
  improveFailedCardTitle: "Fehlgeschlagene Verbesserung",
  improveFailedCardHint:
    "Der Verarbeiter meldet, dass die Verbesserung gescheitert ist. Sie wird nicht übernommen und nicht als neues Rezept gespeichert. Du kannst sie verwerfen.",
  improveGoneCardHint:
    "Das Rezept zu dieser Verbesserung gibt es nicht mehr. Sie wird nicht als neues Rezept gespeichert. Du kannst sie verwerfen.",
  improveApplyLook: "Ansehen und übernehmen",
  improveApplyChanged:
    "Die Notiz wurde inzwischen geändert, deshalb wurde nichts übernommen. Die Karte wird neu geprüft.",
  waitMinutes: "{n} Min.",
  waitHours: "{h} Std. {m} Min.",
  improveFailedLine: "Verbesserung durch {processor} nicht gestartet: {why}",
  improveNowMenu: "Mit {processor} verbessern",
  improveAskText:
    "Diese Notiz hat keinen Link. Der Rezepttext geht an {processor}, die Verbesserung kommt später als Vorschlag.",
  improveAskGithub: "Der Text steht danach im Actions-Lauf deines Repos.",
  retryProposalWaiting:
    "Für dieses Rezept liegt schon eine Verbesserung bereit. Sieh sie dir an, bevor du es noch einmal versuchst.",
  improveNowRead: "Dieses Rezept hat Claude oder GitHub schon gelesen.",
  improveNowSent: "{processor} verbessert „{title}“, das dauert ein paar Minuten.",
  improveNowSentGithub: "{processor} verbessert „{title}“. Das Ergebnis kommt nach dem nächsten Git-Sync.",
  improveNoSave: "Dieser Vorschlag wird nicht als neues Rezept gespeichert.",
  improveSyncingOpen: "Rezept „{title}“ öffnen",
  noImprovementArrived:
    "Es ist keine Verbesserung angekommen. Läuft dein Prozessor nach dem Vertrag 0.9? Die erste Fassung bleibt.",
  github422Improve:
    "Der Workflow kennt die Eingabe „verbessern“ oder „hinweis“ nicht. Aktualisiere deinen Workflow auf den Vertrag 0.9.",
} as const;
