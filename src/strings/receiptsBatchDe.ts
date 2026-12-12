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
  receiptsBatchEntry: "{name}: {chain}, {date}, {amount}",
} as const;
