// What the full-screen view of a card shows (issue #238, ADR 0012): the barcode (EAN-13, EAN-8, Code 128 from src/barcode.ts, or a QR code from src/qrModel.ts)
// with the number in clear text under it, the photo, or "open the app". A number that does not fit the chosen type (wrong
// length or check digit) is no barcode: the view shows the number large at once, with a small line saying why. Pure, tested in tests/cardShow.test.ts.
import { encodeCode128, encodeEan13, encodeEan8, type BarcodeModel, type BarcodeReason } from "./barcode";
import type { Card, CardType } from "./cardsNote";
import { encodeQr, type QrModel } from "./qrModel";

/** Why a number does not fit its type: a barcode reason, or "qr-long" (the text is too long for any QR code). */
export type CardProblem = BarcodeReason | "qr-long";

export type CardShow =
  | { kind: "barcode"; model: BarcodeModel; number: string }
  | { kind: "qr"; model: QrModel; text: string }
  | { kind: "number"; number: string }
  | { kind: "photo"; photo: string }
  | { kind: "app" }
  | { kind: "invalid"; reason: CardProblem; number: string }
  | { kind: "empty" };

const ENCODERS = { ean13: encodeEan13, ean8: encodeEan8, code128: encodeCode128 } as const;

/** Is the number fit for the type? null: yes (or the type needs no check); otherwise why not. */
export function numberProblem(type: CardType | "", number: string): CardProblem | null {
  if (type === "" || type === "app" || !number.trim()) return null;
  if (type === "qr") return encodeQr(number.trim()).ok ? null : "qr-long";
  const r = ENCODERS[type](number);
  return r.ok ? null : r.reason;
}

export interface ShowOptions {
  /** Show the photo although there is a number (a card that has both). */
  photo?: boolean;
}

/** What to show for a card. */
export function showCard(card: Card, o: ShowOptions = {}): CardShow {
  const number = card.number.trim();
  if (card.type === "app") return { kind: "app" };
  if (card.photo && (o.photo || !number)) return { kind: "photo", photo: card.photo };
  if (!number) return { kind: "empty" };
  if (card.type === "") return { kind: "number", number };
  if (card.type === "qr") {
    const q = encodeQr(number);
    return q.ok ? { kind: "qr", model: q.model, text: number } : { kind: "invalid", reason: "qr-long", number };
  }
  const r = ENCODERS[card.type](number);
  return r.ok
    ? { kind: "barcode", model: r.model, number: r.model.text }
    : { kind: "invalid", reason: r.reason, number };
}

/** Can the full-screen view switch between the photo and the number or barcode? */
export const hasBoth = (card: Card): boolean => !!card.photo && !!card.number.trim() && card.type !== "app";
