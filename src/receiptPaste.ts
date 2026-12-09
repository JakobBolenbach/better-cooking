// A picture pasted onto the import step of the receipts (ADR 0014, issue #504): which files a paste carries, when the paste is ours and not the text field's, and
// the read of the clipboard by the button "Paste picture" (a phone, where the field takes no picture). A pasted file is then handled like a dropped one
// (`decideDrop`, `pickedOf`, the one read path of the page); nothing is read or sent here. Pure; tested in tests/receiptPaste.test.ts.
import { tr } from "./i18n";
import type { DroppedFile, DropChoice } from "./receiptDrop";
import { decideDrop } from "./receiptDrop";

/** The part of a ClipboardEvent's `clipboardData` that is looked at (a fake fits in a test). */
export interface PasteData {
  files?: ArrayLike<DroppedFile>;
  types?: ArrayLike<string>;
  items?: ArrayLike<{ kind: string; getAsFile: () => DroppedFile | null }>;
}

const EXTENSION: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};

/** A pasted picture often has no name or none with an extension; the reader takes the type by the bytes, the name only has to read well. */
function named(f: DroppedFile & { type?: string }): DroppedFile {
  if (/\.[a-z0-9]{2,5}$/i.test(f.name)) return f;
  const name = `${f.name || "pasted"}.${EXTENSION[f.type ?? ""] ?? "png"}`;
  return { name, size: f.size, arrayBuffer: () => f.arrayBuffer() };
}

/** The files of a paste: `files`, or the file items where a platform lists the picture only there. */
export function pastedFiles(dt: PasteData | null | undefined): DroppedFile[] {
  if (!dt) return [];
  if (dt.files?.length) return Array.from(dt.files, named);
  const out: DroppedFile[] = [];
  for (const it of Array.from(dt.items ?? [])) {
    const f = it.kind === "file" ? it.getAsFile() : null;
    if (f) out.push(named(f));
  }
  return out;
}

/**
 * Whether a paste is the import step's: it carries a file, and the paste is not text into a field. A copy from a spreadsheet or a web page holds text and a
 * picture of it; pasted into the text field that is the text, as today. Elsewhere on the step the same paste is the picture.
 */
export function pasteIsFile(dt: PasteData | null | undefined, intoField: boolean): boolean {
  if (pastedFiles(dt).length === 0) return false;
  return !(intoField && Array.from(dt?.types ?? []).includes("text/plain"));
}

/** What the paste of file(s) is: the same decision as for a drop (one file, or the message for none or several). */
export const decidePaste = (dt: PasteData | null | undefined): DropChoice => decideDrop(pastedFiles(dt), []);

/** The part of `navigator.clipboard` that is used. */
export interface ClipboardLike {
  read?: () => Promise<{ types: readonly string[]; getType: (t: string) => Promise<Blob> }[]>;
}

/**
 * The button "Paste picture": the pictures on the clipboard, read only on the tap. None gives a message that says what to do; so does a platform without
 * `clipboard.read` or a refused permission (Obsidian on a phone may do either), and the message names the way that works there.
 */
export async function clipboardPicture(clipboard: ClipboardLike | undefined): Promise<DropChoice> {
  if (!clipboard?.read) return { ok: false, message: tr("receiptsPasteBlocked") };
  let items;
  try {
    items = await clipboard.read();
  } catch {
    return { ok: false, message: tr("receiptsPasteBlocked") };
  }
  const files: DroppedFile[] = [];
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith("image/"));
    if (!type) continue;
    try {
      const blob = await item.getType(type);
      files.push(named({ name: "", type, size: blob.size, arrayBuffer: () => blob.arrayBuffer() }));
    } catch {
      return { ok: false, message: tr("receiptsPasteBlocked") };
    }
  }
  if (files.length === 0) return { ok: false, message: tr("receiptsPasteNone") };
  return decideDrop(files, []);
}
