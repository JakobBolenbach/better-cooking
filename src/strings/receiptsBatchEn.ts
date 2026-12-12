// English interface strings of the import of several receipts at once (ADR 0014, issue #551).
import type { receiptsBatchDe } from "./receiptsBatchDe";

export const receiptsBatchEn: Record<keyof typeof receiptsBatchDe, string> = {
  receiptsBatchOf: "Receipt {n} of {total}",
  receiptsBatchReading: "Reading receipt {n} of {total}",
  receiptsBatchCapped: "Only the first {max} of {total} files are taken. Choose the other {left} again afterwards.",
  receiptsBatchSkip: "Skip",
  receiptsBatchAiEach:
    "This receipt was not read here. Only it goes to your AI, and only after your click. For the other receipts the sequence asks one by one.",
  receiptsBatchTitle: "Summary",
  receiptsBatchSaved: "Saved: {count}",
  receiptsBatchSkipped: "Skipped: {count}",
  receiptsBatchSkippedOne: "skipped",
  receiptsBatchUnreadable: "Not readable: {count}",
  receiptsBatchStopped: "Not looked at, the sequence ended before.",
  receiptsBatchEntry: "{name}: {chain}, {date}, {amount}",
};
