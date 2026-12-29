// What the cards page needs from the host and what is open on it (issue #238). The open card and the dialog live in the App
// because they are a layer for Esc (src/ui/keyboard.ts, "cards"). Pure state, no Obsidian.
import { useState } from "preact/hooks";
import type { CardEdit, CardEntry, CardResult } from "../cardsNote";
import type { ListFile } from "../listNoteResolve";
import type { QrRead } from "../qrRead";

/** What the host (Obsidian view or preview) gives the cards page. */
export interface CardsApi {
  /** Text of the cards note ("" without a note). */
  text: string;
  /** Two notes could be the cards note: they, the one in use first (the page lets the user choose). */
  conflict?: ListFile[];
  onChooseNote?: (path: string) => void;
  /** Writes one change; resolves to what happened, or undefined if it could not be written. After a conflict `text` is current. */
  onEdit: (edit: CardEdit) => Promise<CardResult | undefined>;
  /** Saves the photo picked in the dialog in the vault; resolves to the link target, or undefined (a notice says why). */
  onPhoto: (card: string, file: File) => Promise<string | undefined>;
  /** Removes a photo the plugin saved for a dialog that was then not saved (only a file this session created). */
  onPhotoDrop: (target: string) => void;
  /** The address to show a photo from; null if the link is no image of the vault. */
  photoUrl: (target: string) => string | null;
  onOpenNote: () => void;
  /** The device is a phone or tablet (Platform.isMobile): only there a portrait photo is turned on a screen in landscape. */
  mobile?: boolean;
  /** Reads a QR code out of a picked picture (default: src/qrPixels.ts; tests and the preview may give their own). */
  readQr?: (file: Blob) => Promise<QrRead>;
}

/** The dialog: a new card, or one to change (`card` is the card as the dialog opened with it, for compare and set). */
export type CardDialog = { kind: "add" } | { kind: "edit"; card: CardEntry };

export function useCardsUi() {
  /** The card shown full screen: its place in the note and its name. */
  const [shown, setShown] = useState<{ index: number; name: string } | null>(null);
  const [dialog, setDialog] = useState<CardDialog | null>(null);
  return { shown, setShown, dialog, setDialog, close: () => (shown ? setShown(null) : setDialog(null)) };
}
export type CardsUi = ReturnType<typeof useCardsUi>;
