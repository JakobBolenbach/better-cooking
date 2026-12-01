// German strings of the first-start guide (#195).

export const setupDe = {
  setupCommand: "Einrichtung noch einmal starten",
  setupSettingsName: "Einrichtung",
  setupSettingsDesc:
    "Führt dich noch einmal durch das Wichtigste: Sprache, Rezeptordner, Import und dein erstes Rezept. Die Einstellungen bleiben, wie sie sind, bis du etwas änderst.",
  setupSettingsButton: "Einrichtung noch einmal starten",
  setupTitle: "Better Cooking einrichten",
  setupStep: "Schritt {n} von {of}",
  setupSkipAll: "Einrichtung überspringen",
  setupSkipStep: "Überspringen",
  setupDone: "Fertig",
  setupCurrent: "Aktuell",
  setupLater: "Später",

  setupWelcomeTitle: "Willkommen bei Better Cooking",
  setupWelcomeText:
    "Better Cooking macht aus den Rezeptnotizen in deinem Vault eine Küche: stöbern und suchen, Schritt für Schritt mit Timern kochen, die Woche planen und von einer Liste einkaufen. Ein paar kurze Entscheidungen, alle später in den Einstellungen änderbar.",
  setupWelcomeReturning:
    "Du nutzt Better Cooking schon. Hier siehst du, was eingerichtet ist und was noch möglich ist. Es ändert sich nichts, solange du nichts wählst.",

  setupRecipesTitle: "Deine Rezepte",
  setupRecipesText:
    "Better Cooking liest die Notizen direkt in einem Ordner. Wähle den Ordner mit deinen Rezepten oder lass einen neuen anlegen.",
  setupFolderCountMany: "Dein Rezeptordner: {path}, {n} Rezepte",
  setupFolderCountOne: "Dein Rezeptordner: {path}, 1 Rezept",
  setupFolderCountNone: "Dein Rezeptordner: {path}, noch keine Rezepte",
  setupFolderMissing: "Den Ordner {path} gibt es noch nicht.",
  setupFolderOptionMany: "{path} ({n} Rezepte)",
  setupFolderOptionOne: "{path} (1 Rezept)",
  setupFolderOptionNone: "{path} (leer)",
  setupFolderOptionMissing: "{path} (noch nicht angelegt)",
  setupFolderTop: "Oberste Ebene des Vaults",
  setupCreateFolder: "Ordner {path} anlegen und verwenden",
  setupFolderFailed: "Der Ordner konnte nicht angelegt werden.",
  setupNoteLanguageHint:
    "Was Better Cooking in neue Notizen schreibt: Feldnamen, Überschriften und Statuswörter. Gelesen werden immer beide Sprachen.",

  setupImportsTitle: "Wie sollen Rezepte hinzukommen?",
  setupImportsText: "Wähle den Weg, mit dem du starten willst. Du kannst ihn jederzeit in den Einstellungen ändern.",
  setupWayNone: "Ohne KI",
  setupWayNoneText:
    "Rezeptseiten mit Rezeptdaten liest das Plugin selbst, Bildunterschriften und eingefügten Text zerlegt es nach einfachen Regeln. Kostenlos. Außer dem Laden der Seite, die du einfügst, verlässt nichts dein Gerät.",
  setupWayAi: "Deine eigene KI",
  setupWayAiText:
    "Jeder KI-Anbieter mit deinem eigenen Schlüssel: OpenAI, Anthropic, Gemini, Mistral, ein lokales Modell und mehr. Du zahlst den Anbieter oder nutzt sein Gratis-Kontingent. Der Rezepttext geht beim Import an diesen Anbieter.",
  setupWayProcessor: "Claude oder GitHub",
  setupWayProcessorText:
    "Eine Claude-Routine oder eine GitHub Action, die du schon nutzt. Sie liest das Rezept für dich und liefert die Notiz über Git. Dafür braucht es Tokens und etwas Einrichtung, deshalb geschieht das in den Einstellungen.",
  setupWayProcessorGuide: "So richtest du das ein",
  setupWayProcessorSettings: "Einstellungen öffnen",
  setupSettingsManual: "Öffne die Einstellungen von Obsidian und wähle Better Cooking.",
  setupWayKeeps: "Deine bisherige Einrichtung bleibt gespeichert, Importe nutzen sie dann aber nicht mehr.",

  setupAiTitle: "Deine eigene KI",
  setupAiText:
    "Wähle deinen Anbieter und füge deinen Schlüssel ein. „Testen“ schickt eine winzige Anfrage an den Anbieter, ohne etwas zu speichern. Vor einem Klick wird nichts gesendet oder gespeichert.",
  setupAiCurrent: "Aktuell eingerichtet: {name}, {key}.",
  setupAiKeySaved: "Schlüssel gespeichert",
  setupAiKeyNone: "noch kein Schlüssel",
  setupAiKeyNotNeeded: "kein Schlüssel nötig",
  setupAiOwnServer: "Deinen eigenen Server richtest du in den Einstellungen ein.",
  setupAiNotReady: "Es fehlt noch der Schlüssel oder das Modell. Trage sie ein und teste, oder wähle „Später“.",
  setupAiNotReadyAlone: "Es fehlt noch der Schlüssel oder das Modell. Trage sie ein und teste, oder geh zurück.",
  setupAiUse: "Diese KI verwenden",
  setupAiKeepsWay: "„Später“ und „Zurück“ speichern nichts, dein bisheriger Importweg bleibt, wie er ist.",

  setupAiBackKeeps: "„Zurück“ speichert nichts. Dein bisheriger Importweg bleibt, wie er ist.",

  setupFirstTitle: "Dein erstes Rezept",
  setupFirstText: "Hol dir jetzt ein Rezept in den Vault oder sieh dich erst einmal um.",
  setupFirstHaveMany: "Du hast schon {n} Rezepte.",
  setupFirstHaveOne: "Du hast schon 1 Rezept.",
  setupFirstImportTitle: "Ein Rezept aus dem Netz",
  setupFirstExampleTitle: "Sehen, wie ein Rezept aussieht",
  setupFirstLookTitle: "Erst einmal umsehen",
  setupFirstLookText: "Rezepte holst du jederzeit mit „Rezept holen“ in der Seitenleiste.",
  setupFirstImport: "Link einfügen",
  setupFirstImportText: "Öffnet den normalen Import: Link oder Rezepttext einfügen.",
  setupFirstExample: "Beispielrezept hinzufügen",
  setupFirstExampleText:
    "Legt eine kleine Tomatensuppe in deinem Rezeptordner an, damit du siehst, wie ein Rezept aussieht. Du kannst sie jederzeit löschen.",
  setupFirstEmpty: "Mit leerem Ordner beginnen",
  setupFirstOwn: "Zu meinen Rezepten",
  setupExampleAdded: "Beispielrezept angelegt: {title}",
  setupExampleFailed: "Das Beispielrezept konnte nicht angelegt werden: {error}",

  setupDoneTitle: "Fertig eingerichtet",
  setupDoneText:
    "Better Cooking ist bereit. Alles, was du hier gewählt hast, kannst du später in den Einstellungen ändern.",
  setupDoneOpenExample: "Beispielrezept öffnen",
  setupFindTitle: "Wo du was findest",
  setupFindShopping: "Einkaufsliste: der Wagen in der Seitenleiste. Die Zutaten holst du von der Rezeptseite.",
  setupFindPlan: "Wochenplan: der Kalender in der Seitenleiste.",
  setupFindTimers: "Timer: im Kochmodus eine Zeit im Schritt antippen. Sie laufen in der Blase weiter.",
  setupFindSettings:
    "Einstellungen: Einstellungen → Better Cooking. Die Zeile „Einrichtung“ in der Seitenleiste (am Handy im Menü) und der Befehl „Einrichtung noch einmal starten“ bringen diese Seite zurück.",
  setupFindGuide: "Benutzerhandbuch lesen",

  setupChangeTitle: "Einrichtung",
  setupChangeText: "Tippe auf einen Punkt, um nur ihn zu ändern. Gespeichert wird erst, wenn du speicherst.",
  setupChangeAi: "KI ändern",
  setupChangeImports: "Importweg ändern",
  setupChangeFolder: "Rezeptordner ändern",
  setupChangeWholeLine: "Alle Schritte der Reihe nach",
  setupChangeAiNone: "Keine eigene KI eingerichtet",
  setupChangeSaved: "Gespeichert.",
  setupSave: "Speichern",
};
