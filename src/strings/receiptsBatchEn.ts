// English interface strings of the import of several receipts at once (ADR 0014, issue #551).
import type { receiptsBatchDe } from "./receiptsBatchDe";

export const receiptsBatchEn: Record<keyof typeof receiptsBatchDe, string> = {
  receiptsBatchOf: "Receipt {n} of {total}",
  receiptsBatchReading: "Reading receipt {n} of {total}",
  receiptsBatchCapped: "Only the first {max} of {total} files are taken. Choose the other {left} again afterwards.",
  receiptsBatchSkip: "Skip",
  receiptsBatchAiEach: "Each receipt is asked on its own: nothing is sent until your click, and only this one receipt.",
  receiptsBatchStopAsk: "Discard your corrections and skip the remaining receipts? This receipt will not be saved.",
  receiptsBatchLeft: "Not taken, because a run holds {max} files at most ({count}): {names}. Choose them again.",
  receiptsBatchTitle: "Summary",
  receiptsBatchSaved: "Saved: {count}",
  receiptsBatchSkipped: "Skipped: {count}",
  receiptsBatchSkippedOne: "skipped",
  receiptsBatchUnreadable: "Not readable: {count}",
  receiptsBatchStopped: "Not looked at, the sequence ended before.",
  receiptsBatchAllButton: "Read all {count} with my AI",
  receiptsBatchAllAsk:
    "With your click, not before, {count} receipts go one after the other to {provider} (model {model}), one request for each receipt. Every picture shows everything printed on the receipt, including the digits of your card, your loyalty number and the TSE data, and goes to that provider. Its terms apply and your quota is used for each request.",
  receiptsBatchAllOnly: "Read only this receipt",
  receiptsBatchReadUnsaved: "read by the AI, not saved",
  receiptsBatchLeaveAsk: "The AI has read more receipts that are not saved ({count}). End anyway?",
  receiptsBatchLeaveYes: "End",
  receiptsBatchLeaveKeep: "Keep checking",
  receiptsBatchAllProgress: "The AI is reading receipt {n} of {total}",
  receiptsBatchAllWait:
    "The AI is still reading. Back and Esc wait until the running request is done. Stop sends no further request.",
  receiptsBatchAllStop: "Stop",
  receiptsBatchAllStopping:
    "Stopping: the running request finishes and its answer is kept. No further request is sent; the review goes on afterwards.",
  receiptsBatchEntry: "{name}: {chain}, {date}, {amount}",
  receiptsRunHeld: "Receipts waiting for your review: {count}",
  receiptsRunAt: "Receipt {n} of {total} is waiting for your review",
  receiptsRunOne: "A receipt is waiting for your review",
  receiptsRunReading: "The AI is reading a receipt",
  receiptsRunOpen: "A run is still open. Finish it first.",
  receiptsRunWait: "Another read is still going. Wait for it.",
};
