// German interface strings of the import of several receipts at once (ADR 0014, issue #551); added by src/i18n.ts. No dashes in the texts.
export const receiptsBatchDe = {
  receiptsBatchOf: "Bon {n} von {total}",
  receiptsBatchReading: "Bon {n} von {total} wird gelesen",
  receiptsBatchCapped:
    "Es werden nur die ersten {max} von {total} Dateien übernommen. Die übrigen {left} wählst du danach noch einmal.",
  receiptsBatchSkip: "Überspringen",
  receiptsBatchAiEach: "Jeder Bon wird einzeln gefragt: Gesendet wird erst mit deinem Klick, und nur dieser eine Bon.",
  receiptsBatchStopAsk:
    "Korrekturen verwerfen und die restlichen Bons überspringen? Dieser Bon wird nicht gespeichert.",
  receiptsBatchLeft:
    "Nicht übernommen, weil eine Folge höchstens {max} Dateien hat ({count}): {names}. Wähle sie noch einmal.",
  receiptsBatchTitle: "Zusammenfassung",
  receiptsBatchSaved: "Gespeichert: {count}",
  receiptsBatchSkipped: "Übersprungen: {count}",
  receiptsBatchSkippedOne: "übersprungen",
  receiptsBatchUnreadable: "Nicht lesbar: {count}",
  receiptsBatchStopped: "Nicht angesehen, die Folge wurde vorher beendet.",
  receiptsBatchAllButton: "Alle {count} mit meiner KI lesen",
  receiptsBatchAllAsk:
    "Mit deinem Klick, nicht vorher, gehen {count} Bons nacheinander an {provider} (Modell {model}), je Bon eine eigene Anfrage. Auf jedem Bild ist alles zu sehen, was auf dem Kassenbon steht, auch die Ziffern deiner Karte, deine Kundennummer und die TSE Daten, und es geht an diesen Anbieter. Es gelten dessen Bedingungen und dein Kontingent wird je Anfrage belastet.",
  receiptsBatchAllOnly: "Nur diesen Bon lesen",
  receiptsBatchReadUnsaved: "von der KI gelesen, nicht gespeichert",
  receiptsBatchLeaveAsk: "Die KI hat weitere Bons gelesen, die nicht gespeichert sind ({count}). Trotzdem beenden?",
  receiptsBatchLeaveYes: "Beenden",
  receiptsBatchLeaveKeep: "Weiter prüfen",
  receiptsBatchAllProgress: "Die KI liest Bon {n} von {total}",
  receiptsBatchAllWait:
    "Die KI liest noch. Zurück und Esc warten, bis die laufende Anfrage fertig ist. Mit Anhalten startet keine weitere.",
  receiptsBatchAllStop: "Anhalten",
  receiptsBatchAllStopping:
    "Wird angehalten: Die laufende Anfrage läuft noch zu Ende und ihre Antwort wird übernommen. Es wird keine weitere gesendet, danach geht es mit der Prüfung weiter.",
  receiptsBatchEntry: "{name}: {chain}, {date}, {amount}",
  receiptsRunHeld: "Bons warten auf deine Prüfung: {count}",
  receiptsRunAt: "Bon {n} von {total} wartet auf deine Prüfung",
  receiptsRunOne: "Ein Bon wartet auf deine Prüfung",
  receiptsRunReading: "Die KI liest einen Bon",
  receiptsRunOpen: "Ein Lauf ist noch offen. Schließ ihn zuerst ab.",
  receiptsRunWait: "Eine andere Anfrage läuft noch. Warte, bis sie fertig ist.",
} as const;
