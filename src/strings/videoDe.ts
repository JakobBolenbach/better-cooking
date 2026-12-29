// German strings of the video part (ADR 0011): the explanation "So liest die KI Videos", the assumption line and the button.

export const videoDe = {
  videoHelpRow: "So liest die KI Videos",
  videoHelpRowDesc: "Was die KI mit Videos macht, was du dafür brauchst und was es kostet.",
  videoHelpTitle: "So liest die KI Videos",
  videoHelpIntro:
    "Bei vielen Rezept-Reels steht die Zubereitung nur im Video. Mit einem Prozessor kann eine KI das Video für dich ansehen.",
  videoHelpDoesH: "Was passiert",
  videoHelpDoes:
    "Deine Routine holt das Video des Beitrags über Apify und lädt es herunter. Eine KI sieht es sich an und schreibt das Rezept.",
  videoHelpNeedH: "Was du brauchst",
  videoHelpNeed1: "Deine Claude-Routine. Sie ist in diesem Plugin eingerichtet.",
  videoHelpNeed2: "Ein Apify-Konto. Apify liefert das Video.",
  videoHelpNeed3: "Die Video-Adressen von Instagram und TikTok auf der Liste der erlaubten Domains der Cloud-Umgebung.",
  videoHelpNeed4:
    "Optional: ein Google-Gemini-Schlüssel, dort als Netzwerk-Secret gespeichert. Ohne ihn sieht Claude einzelne Bilder.",
  videoHelpCostH: "Was es kostet",
  videoHelpCost:
    "Pro Reel: Apify berechnet eine kleine Gebühr für den Beitrag (siehe dein Apify-Tarif). Gemini ist im kostenlosen Rahmen von Google gratis, sonst etwa ein halber Cent für eine Minute Video. Ohne Gemini zählen die Bilder auf dein Claude-Kontingent.",
  videoHelpDataH: "Wohin deine Daten gehen",
  videoHelpData:
    "Das Video geht an Apify und an Google (Gemini) oder Anthropic (Claude). Gesichter und Stimmen darin gehen mit. Im kostenlosen Rahmen darf Google die Daten nutzen, um seine Produkte zu verbessern.",
  videoHelpMissingH: "Wenn ein Teil fehlt",
  videoHelpMissing1: "Keine Routine: Das Plugin liest nur den Text des Beitrags.",
  videoHelpMissing2: "Kein Apify: Es gibt kein Video, nur der Text des Beitrags wird gelesen.",
  videoHelpMissing3: "Domains nicht erlaubt: Der Download scheitert, nur der Text des Beitrags wird gelesen.",
  videoHelpMissing4:
    "Kein Gemini-Schlüssel: Claude sieht etwa ein Bild pro Sekunde, höchstens 30, und die Untertitel der Plattform. Gesprochenes wird nicht erkannt, bei Reels nur mit Musik sind deshalb viele Schritte ergänzt.",
  videoHelpMissing5: "YouTube ohne Schlüssel: Nur die Beschreibung wird gelesen.",
  videoHelpWhereH: "Wo das Ergebnis erscheint",
  videoHelpWhere:
    "Meist auf der Rezeptseite, als Vorschlag für das Rezept, das das Plugin zuerst geschrieben hat. Auf dem Gerät, das den Import gestartet hat, wird er sofort übernommen, wenn du nichts von Hand geändert hast, und du kannst es rückgängig machen. Sonst wartet er, bis du ihn angesehen und übernommen hast. Konnte das Plugin den Beitrag gar nicht lesen, kommt das Ergebnis als neues Rezept.",
  videoHelpConfirmH: "Ergänzte Schritte bestätigen",
  videoHelpConfirm:
    "Jeder Schritt endet mit (Video 0:12), wenn er im Video zu sehen oder zu hören war, oder mit (Annahme: Grund), wenn der Import ihn ergänzt hat. Bis du sie bestätigst, trägt das Rezept in der Übersicht die Marke „Schritte ergänzt“. Auf der Rezeptseite springt „Zeigen“ zum ersten ergänzten Schritt. Wenn die Schritte passen, tippe auf „Stimmt so“. Die Markierungen bleiben im Text. Rückgängig ist möglich.",
  videoHelpImportLine: "Die KI kann das Video ansehen.",
  videoHelpImportLink: "So liest die KI Videos",
  assumptionsLine: "{n} von {m} Schritten hat der Import ergänzt. Sie sind im Rezept markiert.",
  assumptionsLineOne: "{n} von {m} Schritten hat der Import ergänzt. Dieser Schritt ist im Rezept markiert.",
  assumptionsShow: "Zeigen",
  assumptionsShowName: "Ersten ergänzten Schritt zeigen",
  assumptionsOthers: "Das Rezept bleibt aus anderen Gründen „teilweise“.",
  assumptionsConfirm: "Stimmt so",
  assumptionsConfirmName: "Stimmt so, ergänzte Schritte bestätigen",
  assumptionsBadge: "Schritte ergänzt",
  assumptionsConfirmed: "Ergänzte Schritte bestätigt.",
  assumptionsNotConfirmed:
    "Die ergänzten Schritte konnten nicht bestätigt werden. Die Notiz hat sich geändert oder wird gerade verbessert.",
  assumptionsChanged: "Die Schritte haben sich geändert. Bitte sieh sie dir noch einmal an.",
  assumptionsForeign: "Die Notiz hat eine Bestätigung aus einer neueren Version. Sie wird nicht überschrieben.",
  assumptionsFormat: "Diese Notiz lässt sich hier nicht sicher ändern: Ihr Kopf wird auf zwei Arten gelesen.",
  assumptionsWaiting: "Die Verbesserung läuft oder wartet auf dich. Bestätige danach.",
  assumptionsUndone: "Bestätigung zurückgenommen.",
} as const;
