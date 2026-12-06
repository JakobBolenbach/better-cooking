// German interface strings of the command "Move my notes into Better Cooking" (ADR 0015); added to src/strings/de.ts by src/i18n.ts.

export const moveDe = {
  moveCommand: "Meine Notizen nach Better Cooking verschieben",
  moveTitle: "Notizen nach Better Cooking verschieben",
  moveIntro:
    "Das Plugin verschiebt diese Notizen in den Ordner „Better Cooking“. Gelöscht wird nichts, überschrieben auch nicht. Mit der Vorschau siehst du jede Verschiebung vorher.",
  moveNothing: "Es gibt nichts zu verschieben: Deine Notizen liegen schon in „Better Cooking“ oder fehlen.",
  moveKindShoppingList: "Einkaufsliste",
  moveKindMealPlan: "Wochenplan",
  moveKindStoresNote: "Läden-Notiz",
  moveKindCardsNote: "Kundenkarten-Notiz",
  moveKindPrices: "Ordner mit den geholten Preisen",
  moveKindRecipes: "Rezeptordner",
  moveKindReceipts: "Kassenbons",
  moveLine: "{kind}: „{from}“ nach „{to}“ ({links})",
  moveReceiptsLine:
    "Kassenbons: {n} Notizen und {o} Originale von „{from}“ nach „{to}“ ({links}). Danach nennt die Einstellung „Kassenbon Ordner“ den neuen Ordner.",
  moveReceiptsBlocked:
    "{n} Kassenbons bleiben liegen: Eine Datei mit dem Zielnamen ist schon da. Dann bleibt die Einstellung Kassenbon Ordner unverändert, damit sie nicht auf einen Ort zeigt, den die Kassenbons nicht erreicht haben.",
  moveLinksOne: "1 Link",
  moveLinksMany: "{n} Links",
  moveCollisionExists:
    "Dort gibt es schon eine Datei oder einen Ordner. Das wird nicht überschrieben, diese Verschiebung entfällt.",
  moveCollisionCase:
    "Dort gibt es schon einen Namen, der sich nur in Groß- und Kleinschreibung unterscheidet. Diese Verschiebung entfällt.",
  moveCollisionTwice: "Zwei Verschiebungen hätten dasselbe Ziel. Diese entfällt.",
  moveCollisionPair:
    "Läden-Notiz und Preisordner gehören zusammen: Weil einer von beiden blockiert ist, bleiben beide, wo sie sind.",
  moveLinksOn: "Obsidian ist so eingestellt, dass es Links beim Verschieben anpasst.",
  moveLinksOff:
    "Obsidian passt Links beim Verschieben nur an, wenn die Einstellung „Interne Links automatisch aktualisieren“ an ist. Sie ist jetzt aus: Links auf verschobene Notizen können ins Leere zeigen.",
  moveWarnHead: "Das Plugin sieht nicht, was außerhalb liegt. Bitte prüfe:",
  moveWarnProcessor: "Eine Einrichtung deines Prozessors (Claude, GitHub), die den alten Rezeptordner nennt.",
  moveWarnQueries: "Abfragen (Dataview, Bases), Lesezeichen und andere Plugins, die die alten Pfade nutzen.",
  moveWarnDevices: "Andere Geräte: Aktualisiere dort zuerst das Plugin. Die Einstellungen erreichen nicht jedes Gerät.",
  moveGo: "Verschieben",
  moveCancel: "Abbrechen",
  moveDone: "{n} verschoben.",
  moveFailed: "Verschieben abgebrochen bei „{path}“: {error}. Mach den Befehl noch einmal, er setzt fort.",
  moveUnfinished: "Das Verschieben deiner Notizen ist nicht fertig. Führe den Befehl noch einmal aus.",
  moveOffer:
    "Deine Notizen bleiben, wo sie sind. Wenn du sie im Ordner „Better Cooking“ haben willst, verschiebt sie der Befehl „Meine Notizen nach Better Cooking verschieben“, und er zeigt dir vorher, was sich bewegt.",
  moveTwoPlaces:
    "Deine Notizen von Better Cooking liegen an zwei Orten: oben im Vault und im Ordner „Better Cooking“. Der Befehl „Meine Notizen nach Better Cooking verschieben“ zeigt dir vorher, was sich bewegt. Der Befehl führt zwei Rezeptordner nicht zusammen: Liegen Rezepte in beiden, zeigt er sie als blockiert, lege sie also zuerst von Hand zusammen. Bis dahin zeigt das Plugin die Rezepte oben und nicht die im Ordner, und ein offener Auftrag, dessen Notiz im Ordner liegt, kann offen bleiben. Der andere Ausweg ist ein fester Pfad in den Einstellungen.",
  moveUnfinishedHint:
    "Das Verschieben deiner Notizen ist nicht fertig. Führe den Befehl noch einmal aus, dann sind die Preise wieder da.",
} as const;
