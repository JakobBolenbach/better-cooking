// A picture pasted onto the import step of the receipts (ADR 0014, issue #504): which files a paste carries, when the paste is ours and not the text field's, and
// the read of the clipboard by the button "Paste picture" (a phone, where the field takes no picture). A pasted file is then handled like a dropped one
// (`decideDrop`, `pickedOf`, the one read path of the page); nothing is read or sent here. Pure; tested in tests/receiptPaste.test.ts.
import { tr } from "./i18n";
import type { DroppedFile, DropChoice } from "./receiptDrop";
import { decideDrop } from "./receiptDrop";
import { MIME } from "./receiptFile";

/** The part of a ClipboardEvent's `clipboardData` that is looked at (a fake fits in a test). */
export interface PasteData {
  files?: ArrayLike<DroppedFile>;
  types?: ArrayLike<string>;
  getData?: (type: string) => string;
  items?: ArrayLike<{ kind: string; getAsFile: () => DroppedFile | null }>;
}

/** A pasted picture often has no name or none with an extension; the reader takes the type by the bytes, the name only has to read well. An unknown type gets none. */
function named(f: DroppedFile & { type?: string }): DroppedFile {
  if (/\.[a-z0-9]{2,5}$/i.test(f.name)) return f;
  const ext = f.type === "application/pdf" ? "pdf" : Object.entries(MIME).find(([, mime]) => mime === f.type)?.[0];
  const name = ext ? `${f.name || "pasted"}.${ext}` : f.name || "pasted";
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

/** The text a paste carries (empty when none, or only blanks). */
export const pastedText = (dt: PasteData | null | undefined): string => dt?.getData?.("text/plain") ?? "";

/**
 * What a paste is for the import step. Into a field it is the field's (text), except a picture alone, which is ours. Elsewhere on the page text opens the
 * text field with it (the free local reader), and a picture alone is taken as a file: a copy from a spreadsheet or a web page holds text and a picture of
 * it, and the text is what the user wants (not so in the paste target of a phone).
 */
export function pasteKind(
  dt: PasteData | null | undefined,
  intoField: boolean,
  /** The paste target of a phone: a picture wins over a text (a picture copied in Safari carries its address as text). */
  pictureFirst = false,
): "file" | "text" | "none" {
  if (intoField && Array.from(dt?.types ?? []).includes("text/plain")) return "none";
  if (pictureFirst && pastedFiles(dt).length > 0) return "file";
  if (!intoField && pastedText(dt).trim() !== "") return "text";
  return pastedFiles(dt).length > 0 ? "file" : "none";
}

/** Where the target of a paste is, seen from the page: inside it, around it (an ancestor: the tab or view Obsidian focuses), nothing (the body), or somewhere else. */
export type PasteWhere = "inside" | "around" | "bare" | "elsewhere";

/**
 * Whether a paste is this page's: from inside it always; from the element around it (the focus Obsidian leaves on the tab after a click on the page) or from no
 * element at all only while the page is the tab in front and shown. Never from another element (an editor or a field of another tab).
 */
export const pasteIsMine = (where: PasteWhere, inFront: () => boolean): boolean =>
  where === "inside" || ((where === "around" || where === "bare") && inFront());

/** Whether a name is one that a paste gets for lack of its own (the browser's "image.png", or the one `named` makes): the card says "Pasted picture" then. */
export const isGenericPastedName = (name: string): boolean => /^(pasted|image)(\.[a-z0-9]{2,5})?$/i.test(name);

/** What the paste of file(s) is: the same decision as for a drop (one file, or the message for none or several). */
export const decidePaste = (dt: PasteData | null | undefined): DropChoice => decideDrop(pastedFiles(dt), []);

/** The part of `navigator.clipboard` that is used. */
export interface ClipboardLike {
  read?: () => Promise<{ types: readonly string[]; getType: (t: string) => Promise<Blob> }[]>;
}
/** The part of `navigator.permissions` that is used, where there is one. */
export interface PermissionsLike {
  query: (d: PermissionDescriptor) => Promise<{ state: string }>;
}

export type PictureChoice = DropChoice & { blocked?: boolean };

const blocked = (): PictureChoice => ({ ok: false, message: tr("receiptsPasteBlocked"), blocked: true });

/**
 * The button "Paste picture": the pictures on the clipboard, read only on the tap. None gives a message that says what to do; so does a platform without
 * `clipboard.read` or a refused permission (Obsidian on a phone may do either): that one is `blocked`, so that the page offers a paste target (a field to long-press) in place of the button.
 */
export async function clipboardPicture(
  clipboard: ClipboardLike | undefined,
  permissions?: PermissionsLike,
): Promise<PictureChoice> {
  if (!clipboard?.read) return blocked();
  // Where the platform can say it beforehand, a refusal is known without the prompt that would come with the read.
  const state = await permissions?.query({ name: "clipboard-read" as PermissionName }).then(
    (r) => r.state,
    () => undefined,
  );
  if (state === "denied") return blocked();
  let items;
  try {
    items = await clipboard.read();
  } catch {
    return blocked();
  }
  const files: DroppedFile[] = [];
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith("image/"));
    if (!type) continue;
    try {
      const blob = await item.getType(type);
      files.push(named({ name: "", type, size: blob.size, arrayBuffer: () => blob.arrayBuffer() }));
    } catch {
      return blocked();
    }
  }
  if (files.length === 0) return { ok: false, message: tr("receiptsPasteNone") };
  return decideDrop(files, []);
}
