// English interface strings of the receipts (ADR 0014).
import type { receiptsDe } from "./receiptsDe";

export const receiptsEn: Record<keyof typeof receiptsDe, string> = {
  pageReceipts: "Receipts",
  receiptsCommand: "Import a receipt",
  receiptsImportButton: "Import a receipt",
  receiptsIntro:
    "Read a digital receipt (a PDF with text, for example the eBon of REWE or Penny) or pasted text. You check the lines and correct single fields. A note is only made in your vault when you save. Nothing is sent over the network.",
  receiptsWarn:
    "The notes hold what you bought and lie in the folder Private, which is not encrypted. If your vault is in a public git repository or a shared folder, others can see your purchases. The plugin never copies card numbers, payment data or TSE data into the note.",
  receiptsFromVault: "Choose a file from the vault",
  receiptsFromDevice: "Choose a file from this device",
  receiptsPaste: "Or paste the text of the receipt",
  receiptsPastePlaceholder: "Paste the text of the receipt here",
  receiptsPasteRead: "Read text",
  receiptsReading: "Reading",
  receiptsPickPlaceholder: "Search a PDF in the vault",
  receiptsNoPdfInVault: "There is no PDF in the vault.",
  receiptsLimit:
    "Without your own AI that takes pictures, only receipts as a PDF with text can be read. This plugin does not read photos or screenshots yet.",
  receiptsErrSize: "The file is larger than 5 MB. A receipt is smaller.",
  receiptsErrPages: "The PDF has more than 10 pages. A receipt has one or two.",
  receiptsErrItems: "The PDF holds too much text for a receipt.",
  receiptsErrScan:
    "The PDF has no text layer, it is a scan or a photo. Reading pictures with your own AI is planned and not built yet.",
  receiptsErrFailed: "The PDF could not be opened.",
  receiptsErrEmpty: "No text was found.",
  receiptsErrLayout: "The plugin does not know this layout yet. So far it reads the eBons of REWE and Penny.",
  receiptsErrTotal: "The total (SUMME EUR) was not found, so this is not a complete receipt.",
  receiptsErrLines: "No item lines were found.",
  receiptsReviewTitle: "Check the receipt",
  receiptsReviewIntro:
    "The plugin read these lines. Correct what was read wrongly. Nothing is saved until you tap Save.",
  receiptsChain: "Store",
  receiptsChainUnknown: "The plugin does not know this store. Please confirm the name.",
  receiptsDate: "Date",
  receiptsTime: "Time",
  receiptsTotal: "Total on the receipt",
  receiptsSum: "Sum of lines: {sum}, printed total: {total}",
  receiptsDifference: "The lines differ from the total by {diff} EUR.",
  receiptsVatMismatch: "The receipt's tax table does not match the lines of class {classes}.",
  receiptsLineName: "Printed name",
  receiptsLineQty: "Qty",
  receiptsLineUnitPrice: "Unit price",
  receiptsLineTotal: "Total",
  receiptsLineDiscount: "Discount {amount}",
  receiptsLineDeposit: "Deposit",
  receiptsLineItem: "Item",
  receiptsLinePack: "Pack",
  receiptsLinePackSuggested: "Suggested {pack}",
  receiptsLinePackSuggestedHint: "Suggested from an earlier receipt, tap to use",
  receiptsLineKind: "Price kind",
  receiptsKindNone: "unknown",
  receiptsKindRegular: "Regular price",
  receiptsKindOffer: "Offer",
  receiptsKindNote:
    "The plugin cannot tell an offer price from a regular price on a receipt. Only what you confirm is a regular price.",
  receiptsMarkRegular: "Confirm marked lines as regular price",
  receiptsSelect: "Mark {name}",
  receiptsRemoveLine: "Remove line {name}",
  receiptsDuplicate: "This receipt is already saved: {path}. You can still save it.",
  receiptsDuplicateWeak:
    "Without a time, all purchases of one day at one store with the same total and number of lines look the same.",
  receiptsKeepOriginal: "Keep the original with this receipt",
  receiptsKeepOriginalHint:
    "The original contains everything printed on the receipt, card numbers and TSE data included. It is only stored when you save.",
  receiptsNoOriginalForText: "Pasted text has no original.",
  receiptsLineFed: "Goes into the price book.",
  receiptsFeed: "Add regular prices to my price book",
  receiptsFeedLines: "Lines for the price book: {count}, at the store {store}.",
  receiptsFeedNone:
    "No line is confirmed as regular price with a pack size yet. Confirm lines and fill in the pack size to add them.",
  receiptsFeedNoStop:
    "Not possible: no stop of {chain} is in use. Add a stop of this chain under Stores & prices, then review the receipt again.",
  receiptsFeedHint:
    "Only lines you confirmed as regular price with a pack size, and weighed lines, are added. An offer line never is.",
  receiptsFed:
    "Price book: {added} added, {updated} updated, {removed} removed, {skipped} left out (a newer price is there).",
  receiptsFedNoStop: "The price book was not changed: no stop of this chain is in use any more.",
  receiptsFedFailed: "The receipt is saved, but the price book could not be updated: {error}",
  receiptsSave: "Save",
  receiptsSaveDifference: "Save with difference",
  receiptsCancel: "Discard",
  receiptsSaved: "Receipt saved: {path}",
  receiptsFileLeft: "The file could not be removed again: {file}",
  receiptsSaveFailed: "The receipt could not be saved: {error}",
  receiptsOpenNote: "Open note",
  receiptsAnother: "Import another receipt",
  receiptsSavedTo: "Saved in {folder}",
  setReceiptsFolder: "Receipts folder",
  briefReceiptsFolder:
    "The folder of the receipt notes, with a subfolder per year. Empty: automatic, in the folder Private.",
  setReceiptsFolderDesc:
    "Empty lets the plugin choose the place (Better Cooking/Private/Receipts or Private/Receipts). A path here always wins.",
  setKeepReceipt: "Keep the original of receipts",
  briefKeepReceipt: "The preset of the box in the review. Off by default.",
  setKeepReceiptDesc:
    "The original (PDF) contains everything printed on the receipt. You can change it for each receipt.",
};
