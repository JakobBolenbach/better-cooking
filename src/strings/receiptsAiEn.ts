// English interface strings of the picture route of the receipts (ADR 0014, route 2).
import type { receiptsAiDe } from "./receiptsAiDe";

export const receiptsAiEn: Record<keyof typeof receiptsAiDe, string> = {
  receiptsImageIntro:
    "This is a picture. Better Cooking has no text recognition of its own for pictures, only your own AI can read it.",
  receiptsDropHere: "Drop the receipt here",
  receiptsDropZone: "Drag a PDF or picture here, or paste it with {key}",
  receiptsPastePicture: "Paste picture",
  receiptsPasteTarget: "Long-press here and choose Paste",
  receiptsChosenPasted: "Pasted picture",
  receiptsChosenRemove: "Remove",
  receiptsChosenLabel: "Chosen file",
  receiptsZoneLabel: "Choose a PDF or picture",
  receiptsChosenPicture: "Picture chosen: {name}",
  receiptsChosenPdf: "PDF chosen: {name}",
  receiptsPasteNone: "There is no picture on the clipboard. Copy the screenshot of the receipt first.",
  receiptsPasteBlocked:
    "This device does not let Better Cooking read the clipboard. Long-press the field and choose Paste, or save the picture and choose it with Choose from this device.",
  receiptsDropMany: "That is more than one file. Drop one receipt at a time; none is read.",
  receiptsDropNone: "That was not a file. Drop a PDF or a picture of a receipt.",
  receiptsErrRead: "File not readable. It may be deleted, locked or not a file.",
  receiptsErrType: "This file is neither a PDF nor a picture (PNG, JPEG, WebP or HEIC). It is not read.",
  receiptsErrImageSize: "The file is larger than 15 MB. Make it smaller or take a new photo.",
  receiptsAiAsk:
    "Your receipt goes to {provider} (model {model}) only after your click, not before. The picture shows everything printed on the receipt, including the digits of your card, your loyalty number and the TSE data, and it goes to that provider. Its terms apply and your quota is used. The plugin does not store these details, except in the original if you keep it, and does not ask for them.",
  receiptsAiUnsure:
    "Better Cooking does not know whether your model understands pictures. If it does not, the provider answers with an error.",
  receiptsAiButton: "Read with my AI",
  receiptsAiReading: "The AI is reading",
  receiptsAiNone:
    "To read pictures you need your own AI that takes pictures (Anthropic, OpenAI or compatible, for example Gemini). Set it up in the settings. Nothing was sent. A PDF with text needs no AI.",
  receiptsAiNoImages:
    "The model {model} at {provider} does not take pictures. Choose a model with picture input in the settings. Nothing was sent.",
  receiptsAiDecode:
    "The picture could not be read here (format or device). Save it as PNG or JPEG or take a screenshot. Nothing was sent.",
  receiptsAiTooTall:
    "The picture is too long for a receipt (more than 8 strips). Crop it or take a new photo. Nothing was sent.",
  receiptsAiTooBig:
    "The picture is still too big for one request after it was made smaller (4 MB per strip, 12 MB in all). Nothing was sent.",
  receiptsAiPdfDraw:
    "The pages of this PDF could not be drawn as a picture here. Take a screenshot or a photo of the receipt and choose that picture. Nothing was sent.",
  receiptsAiNoJson: "The AI's answer was not a readable receipt. You can try again.",
  receiptsAiNotReceipt: "The AI sees no receipt in the picture ({reason}).",
  receiptsAiNoTotal: "The AI found no total. Then this is not a complete receipt.",
  receiptsAiNoLines: "The AI found no item lines.",
  receiptsAiCrop: "Crop the photo to the receipt. It saves quota and reads more exactly.",
  receiptsAiTooLong:
    "The AI's answer was cut off, the receipt is too long for one request. Split the picture or crop it. Nothing is sent again.",
  receiptsAiBusy: "The AI is reading a receipt. Wait until it is done.",
  receiptsAiEdge: "Where the strips meet, lines may be doubled or missing, especially if there is a difference.",
  receiptsAiCheck:
    "Your AI read these lines from the picture and they can be wrong. Compare them with the receipt before you save.",
};
