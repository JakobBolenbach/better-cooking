// The loyalty cards in the vault (issue #238, ADR 0012): reads and changes the cards note and, only when the user picks a
// photo in the card dialog, saves it in the vault's attachment folder and links it. The text work is src/cardsNote.ts.
// Compare and set: an edit names the card as the dialog saw it, and nothing is written if the note has another by then.
import { Notice, TFile, normalizePath } from "obsidian";
import type BetterCookingPlugin from "./main";
import { NOTE_WORDS } from "./noteFormat";
import { applyCardEdit, imageTarget, type CardEdit, type CardResult } from "./cardsNote";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import { findFile } from "./vaultNames";

/** Largest photo taken (a phone photo is a few MB). */
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

/** A file name for a card photo: the card's name as plain letters and digits, and the picked file's extension. */
export function photoName(card: string, picked: string): string {
  const slug = card
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const ext = /\.([A-Za-z0-9]{2,5})$/.exec(picked)?.[1].toLowerCase() ?? "";
  return `${slug || "card"}-card.${ext}`;
}

export class CardsService {
  constructor(private plugin: BetterCookingPlugin) {}

  private get app() {
    return this.plugin.app;
  }

  /** The file the cards note uses (the setting, an existing default note or the default of the note language). */
  path(): string {
    return this.plugin.lists.choice("cards").path;
  }

  /** Text of the cards note; empty without a note. */
  async readText(): Promise<string> {
    await this.plugin.lists.settle();
    const file = findFile(this.app.vault, this.path());
    return file ? this.app.vault.cachedRead(file) : "";
  }

  /** One change of the card dialog: the new text and what happened (undefined: it could not be written, a notice says why). */
  async edit(edit: CardEdit): Promise<{ text: string; result: CardResult } | undefined> {
    await this.plugin.lists.settle();
    const path = this.path();
    const lang = this.plugin.noteLang();
    // Only saving creates the note; removing from a note that is not there has nothing to do.
    if (edit.kind === "remove" && !findFile(this.app.vault, path)) return { text: "", result: "ok" };
    try {
      let result: CardResult = "ok";
      const text = await this.plugin.lists.change(path, (before) => {
        const r = applyCardEdit(before, edit, lang, NOTE_WORDS[lang].cards);
        result = r.result;
        return r.text;
      });
      return { text, result };
    } catch (e) {
      new Notice(tr("cardsFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /**
   * Saves the photo the user picked in the dialog as a file in the attachment folder of the vault and returns the link
   * target for the note; undefined if it is no image, too large or could not be saved (a notice says why).
   */
  async savePhoto(
    card: string,
    picked: { name: string; size: number; read: () => Promise<ArrayBuffer> },
  ): Promise<string | undefined> {
    const name = photoName(card, picked.name);
    if (!imageTarget(name)) {
      new Notice(tr("cardsPhotoType"));
      return undefined;
    }
    if (picked.size > MAX_PHOTO_BYTES) {
      new Notice(tr("cardsPhotoSize"));
      return undefined;
    }
    try {
      const note = this.path();
      const path = await this.app.fileManager.getAvailablePathForAttachment(name, note);
      const file = await this.app.vault.createBinary(normalizePath(path), await picked.read());
      return imageTarget(this.app.metadataCache.fileToLinktext(file, note)) || undefined;
    } catch (e) {
      new Notice(tr("cardsFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /** The address to show a photo from: only an image of the vault that the link names; null otherwise. */
  photoUrl(target: string): string | null {
    const clean = imageTarget(target);
    if (!clean) return null;
    const file = this.app.metadataCache.getFirstLinkpathDest(clean, this.path());
    return file instanceof TFile && imageTarget(file.path) ? this.app.vault.getResourcePath(file) : null;
  }

  /** The note itself, for power users (created with its title if missing). */
  async openNote(): Promise<void> {
    await this.plugin.lists.settle();
    const path = this.path();
    if (!findFile(this.app.vault, path)) {
      await this.plugin.lists.change(path, () => `# ${NOTE_WORDS[this.plugin.noteLang()].cards}\n`);
    }
    const file = findFile(this.app.vault, path);
    if (file) await this.app.workspace.getLeaf("tab").openFile(file);
  }
}
