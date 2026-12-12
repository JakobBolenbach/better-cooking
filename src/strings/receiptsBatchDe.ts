// German interface strings of the import of several receipts at once (ADR 0014, issue #551); added by src/i18n.ts. No dashes in the texts.
export const receiptsBatchDe = {
  receiptsBatchOf: "Bon {n} von {total}",
  receiptsBatchReading: "Bon {n} von {total} wird gelesen",
  receiptsBatchCapped:
    "Es werden nur die ersten {max} von {total} Dateien übernommen. Die übrigen {left} wählst du danach noch einmal.",
  receiptsBatchSkip: "Überspringen",
  receiptsBatchAiEach:
    "Dieser Bon wurde nicht hier gelesen. Zu deiner KI geht nur er, und nur nach deinem Klick. Für die anderen Bons fragt die Folge einzeln.",
  receiptsBatchTitle: "Zusammenfassung",
  receiptsBatchSaved: "Gespeichert: {count}",
  receiptsBatchSkipped: "Übersprungen: {count}",
  receiptsBatchSkippedOne: "übersprungen",
  receiptsBatchUnreadable: "Nicht lesbar: {count}",
  receiptsBatchStopped: "Nicht angesehen, die Folge wurde vorher beendet.",
  receiptsBatchEntry: "{name}: {chain}, {date}, {amount}",
} as const;
