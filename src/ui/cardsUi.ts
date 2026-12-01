// What the cards page needs from the host and what is open on it (issue #238). The open card and the dialog live in the App
// because they are a layer for Esc (src/ui/keyboard.ts, "cards"). Pure state, no Obsidian.
import { useState } from "preact/hooks";
import type { Card, CardEdit, CardResult } from "../cardsNote";

/** What the host (Obsidian view or preview) gives the cards page. */
export interface CardsApi {
  /** Text of the cards note ("" without a note). */
  text: string;
  /** Writes one change; resolves to what happened, or undefined if it could not be written. */
  onEdit: (edit: CardEdit) => Promise<CardResult | undefined>;
  /** Saves the photo picked in the dialog in the vault; resolves to the link target, or undefined (a notice says why). */
  onPhoto: (card: string, file: File) => Promise<string | undefined>;
  /** The address to show a photo from; null if the link is no image of the vault. */
  photoUrl: (target: string) => string | null;
  onOpenNote: () => void;
}

/** The dialog: a new card, or one to change (`card` is the card as the dialog opened with it, for compare and set). */
export type CardDialog = { kind: "add" } | { kind: "edit"; card: Card };

export function useCardsUi() {
  /** Name of the card shown full screen. */
  const [shown, setShown] = useState<string | null>(null);
  const [dialog, setDialog] = useState<CardDialog | null>(null);
  return { shown, setShown, dialog, setDialog, close: () => (shown ? setShown(null) : setDialog(null)) };
}
export type CardsUi = ReturnType<typeof useCardsUi>;
