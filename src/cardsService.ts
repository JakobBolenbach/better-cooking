// The loyalty cards in the vault (issue #238, ADR 0012): reads and changes the cards note and, only when the user picks a
// photo in the card dialog, saves it in the vault's attachment folder and links it. The text work is src/cardsNote.ts.
// Compare and set: an edit names the card as the dialog saw it, and nothing is written if the note has another by then.
import { Notice, TFile, normalizePath, type App } from "obsidian";
import { NOTE_WORDS, type NoteLang } from "./noteFormat";
import type { ListFiles } from "./listFiles";
import { applyCardEdit, imageTarget, type CardEdit, type CardResult } from "./cardsNote";
import { errorText } from "./failedText";
import { tr } from "./i18n";
import { changeNote, findFile } from "./vaultNames";

/** Largest photo taken (a phone photo is a few MB). */
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

/** Raster images Obsidian shows and a phone gives: the extension for a picked file's type (SVG is no photo). */
const PHOTO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** The extension for a photo: from its type, else from its file name if that is a raster image; "" if it is neither. */
export function photoExtension(type: string, name: string): string {
  const byType = PHOTO_EXT[type.toLowerCase()];
  if (byType) return byType;
  if (type) return "";
  const ext = /\.([A-Za-z0-9]{2,5})$/.exec(name)?.[1].toLowerCase() ?? "";
  return ext === "jpeg" ? "jpg" : Object.values(PHOTO_EXT).includes(ext) ? ext : "";
}

/** A file name for a card photo: the card's name as plain letters and digits (no accents) and the extension. */
export function photoName(card: string, extension: string): string {
  const slug = card
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || "card"}-card.${extension}`;
}

/** What the service needs from the plugin. */
export interface CardsHost {
  app: App;
  noteLang: () => NoteLang;
  lists: Pick<ListFiles, "settle" | "cardsPath">;
  /** The path the user (or an earlier write) set; empty: the note is found automatically. */
  own: () => string;
  /** Stores the path of the note in the settings. */
  pin: (path: string) => Promise<void> | void;
}

export class CardsService {
  /** Photos this session saved, by link target: only these may be removed again if the dialog is not saved. */
  private fresh = new Map<string, TFile>();

  constructor(private host: CardsHost) {}

  private get app() {
    return this.host.app;
  }

  private get heading() {
    return `# ${NOTE_WORDS[this.host.noteLang()].cardsNote}\n`;
  }

  /** The file the cards note uses (the setting, an existing default note or the default of the note language). */
  path(): string {
    return this.host.lists.cardsPath();
  }

  /** Text of the cards note; empty without a note. */
  async readText(): Promise<string> {
    await this.host.lists.settle();
    const file = findFile(this.app.vault, this.path());
    return file ? this.app.vault.cachedRead(file) : "";
  }

  /** One change of the card dialog: the new text and what happened (undefined: it could not be written, a notice says why). */
  async edit(edit: CardEdit): Promise<{ text: string; result: CardResult } | undefined> {
    await this.host.lists.settle();
    const path = this.path();
    const lang = this.host.noteLang();
    // Only saving creates the note; removing from a note that is not there has nothing to do.
    if (edit.kind === "remove" && !findFile(this.app.vault, path)) return { text: "", result: "ok" };
    // A card the dialog knew is not in a note that is not there: nothing is created for it.
    if (edit.kind === "save" && edit.before && !findFile(this.app.vault, path)) return { text: "", result: "conflict" };
    try {
      let result: CardResult = "ok";
      const text = await changeNote(this.app.vault, path, (before) => {
        const r = applyCardEdit(before, edit, lang, NOTE_WORDS[lang].cardsNote);
        result = r.result;
        return r.text;
      });
      // Every write pins the note while no path is set, so it is found again whatever its content or name (counting only governs
      // adopting other files). Nothing is pinned for a change that was refused.
      if (result === "ok") await this.pinAuto(path);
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
    picked: { name: string; type: string; size: number; read: () => Promise<ArrayBuffer> },
  ): Promise<string | undefined> {
    const ext = photoExtension(picked.type, picked.name);
    const name = photoName(card, ext);
    if (!ext) {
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
      const target = imageTarget(this.app.metadataCache.fileToLinktext(file, note));
      if (!target) {
        await this.app.fileManager.trashFile(file);
        new Notice(tr("cardsPhotoType"));
        return undefined;
      }
      this.fresh.set(target, file);
      return target;
    } catch (e) {
      new Notice(tr("cardsFailed", { error: errorText(e) }));
      return undefined;
    }
  }

  /** A photo this session saved for a dialog that was not saved: the file goes to the trash (never another file). */
  dropPhoto(target: string): void {
    const file = this.fresh.get(target);
    this.fresh.delete(target);
    if (file)
      void this.app.fileManager.trashFile(file).catch(() => new Notice(tr("cardsPhotoLeft", { file: file.path })));
  }

  /** The address to show a photo from: only an image of the vault that the link names; null otherwise. */
  photoUrl(target: string): string | null {
    const clean = imageTarget(target);
    if (!clean) return null;
    const file = this.app.metadataCache.getFirstLinkpathDest(clean, this.path());
    return file instanceof TFile && imageTarget(file.path) ? this.app.vault.getResourcePath(file) : null;
  }

  /** Stores the path of the note in use, unless a path is set already. */
  private async pinAuto(path: string): Promise<void> {
    if (!this.host.own().trim()) await this.host.pin(path);
  }

  /** The note itself, for power users (created with its title if missing). */
  async openNote(): Promise<void> {
    await this.host.lists.settle();
    const path = this.path();
    // Created only if it is still missing when the write happens: a note that appeared meanwhile is never overwritten. A new note is
    // pinned at once, so another click opens it again instead of making one more.
    await changeNote(this.app.vault, path, (t) => t || this.heading);
    await this.pinAuto(path);
    const file = findFile(this.app.vault, path);
    if (file) await this.app.workspace.getLeaf("tab").openFile(file);
  }
}
