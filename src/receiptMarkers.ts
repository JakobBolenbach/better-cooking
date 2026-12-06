// Which notes of a folder carry the receipt marker (ADR 0014 "Receipt notes"): the layout evidence (candidate (d) of ADR 0015) and the folder fallback
// are decisions about where a note is written, so they read the head of the file with `cachedRead`, never the metadata cache, and a note whose head is
// not read yet counts as marked. A head is read once per change time. Obsidian layer; the rule on the text is `hasReceiptMarker` (src/receiptNote.ts).
// Tested in tests/receiptMarkers.test.ts.
import { TFile, type TFolder, type Vault } from "obsidian";
import { nameKey } from "./folder";
import { hasReceiptMarker } from "./receiptNote";
import { evidenceFolders } from "./receiptPlaces";
import { findFolder } from "./vaultNames";

/** What is known of the notes below some folders. */
export interface MarkerState {
  /** At least one note is known to carry the marker. */
  marked: boolean;
  /** At least one note has not been read at its present change time. */
  unread: boolean;
}

const isMd = (f: unknown): f is TFile => f instanceof TFile && f.extension.toLowerCase() === "md";
const isFolder = (f: unknown): f is TFolder => !!f && typeof f === "object" && "children" in f;
/** How much of a note is read: the front matter is at its start. */
const HEAD = 4000;

export class ReceiptMarkers {
  private heads = new Map<string, { mtime: number; marked: boolean }>();

  constructor(
    private vault: Vault,
    /** Called when a head was read, so the layout is looked at again. */
    private changed: () => void = () => undefined,
  ) {}

  /** The notes below a folder, at any depth; none when the folder does not exist (spelled as it is in the vault). */
  files(folder: string): TFile[] {
    const real = findFolder(this.vault, folder);
    const root = real === null ? null : real ? this.vault.getFolderByPath(real) : this.vault.getRoot();
    const out: TFile[] = [];
    const walk = (f: TFolder) => {
      for (const c of f.children) {
        if (isMd(c)) out.push(c);
        else if (isFolder(c)) walk(c);
      }
    };
    if (root) walk(root);
    return out;
  }

  /** Is `path` a note below one of the evidence folders (the top-level `Privat/Kassenbons` or `Private/Receipts`)? A cheap path test. */
  inEvidence(path: string): boolean {
    const key = nameKey(path);
    return evidenceFolders().some((f) => key.startsWith(`${nameKey(f)}/`));
  }

  /** `true` or `false` when the head was read at the note's present change time; undefined when it was not. */
  private known(f: TFile): boolean | undefined {
    const h = this.heads.get(f.path);
    return h && h.mtime === f.stat.mtime ? h.marked : undefined;
  }

  /** What is known of the notes below the folders: marked ones, and unread ones (which count as marked for a decision). */
  state(folders: readonly string[]): MarkerState {
    let marked = false;
    let unread = false;
    for (const f of folders.flatMap((d) => this.files(d))) {
      const k = this.known(f);
      if (k === undefined) unread = true;
      else if (k) marked = true;
    }
    return { marked, unread };
  }

  /** Does a folder hold a marked note, or one not read yet (which counts as marked)? */
  holds(folder: string): boolean {
    const s = this.state([folder]);
    return s.marked || s.unread;
  }

  /** Reads the heads of the notes below the folders that are not read yet, file by file, and stops in a folder at its first marked note. */
  async settle(folders: readonly string[]): Promise<void> {
    for (const folder of folders) {
      for (const f of this.files(folder)) {
        const k = this.known(f);
        if (k === true) break;
        if (k === false) continue;
        const mtime = f.stat.mtime;
        try {
          const marked = hasReceiptMarker((await this.vault.cachedRead(f)).slice(0, HEAD));
          this.heads.set(f.path, { mtime, marked });
          this.changed();
          if (marked) break;
        } catch {
          // Not readable now: stays unread, which counts as marked.
        }
      }
    }
  }

  /** A note was deleted or renamed: its head is forgotten. */
  forget(path: string): void {
    this.heads.delete(path);
  }
}
