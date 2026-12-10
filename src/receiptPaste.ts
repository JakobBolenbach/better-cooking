// A picture pasted onto the import step of the receipts (ADR 0014, issue #504): which files a paste carries, when the paste is ours and not the text field's, and
// the read of the clipboard by the button "Paste picture" (a phone) and by the key fallback (#548). A pasted file is then handled like a dropped one
// (`decideDrop`, `pickedOf`, the one read path of the page); nothing is read or sent here. Pure; tested in tests/receiptPaste.test.ts.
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

/** What `navigator.clipboard.read()` gave: the pictures (named like a pasted one) and the text, empty when there is none. */
export interface ClipboardContent {
  files: DroppedFile[];
  text: string;
}

/**
 * A read that failed: "refused" by the platform without any dialog (the permission is known to be denied, or the read was rejected at once, as Android does),
 * so that a button would do nothing for good; "dismissed" after a bubble the user could see (iOS asks "Paste" and a tap elsewhere rejects the read).
 */
export type ClipboardRead = ClipboardContent | { failed: "refused" | "dismissed" };

/** A read rejected sooner than this had no dialog behind it: a refusal, not a dismissal. */
export const QUICK_REFUSAL_MS = 300;

/** Reads the clipboard through `navigator.clipboard.read()`; a read that cannot be made or fails says why in `failed`, no message is made here. */
export async function readClipboard(
  clipboard: ClipboardLike | undefined,
  permissions?: PermissionsLike,
  now: () => number = Date.now,
): Promise<ClipboardRead> {
  if (!clipboard?.read) return { failed: "refused" };
  const state = await permissions?.query({ name: "clipboard-read" as PermissionName }).then(
    (r) => r.state,
    () => undefined,
  );
  if (state === "denied") return { failed: "refused" };
  const out: ClipboardContent = { files: [], text: "" };
  const started = now();
  try {
    for (const item of await clipboard.read()) {
      const type = item.types.find((t) => t.startsWith("image/"));
      if (type) {
        const blob = await item.getType(type);
        out.files.push(named({ name: "", type, size: blob.size, arrayBuffer: () => blob.arrayBuffer() }));
      }
      // An item may hold a picture and its text (a copy from Office): both are kept.
      if (item.types.includes("text/plain") && !out.text) out.text = await (await item.getType("text/plain")).text();
    }
  } catch {
    return { failed: now() - started < QUICK_REFUSAL_MS ? "refused" : "dismissed" };
  }
  return out;
}

/** What the button "Paste picture" makes of a read: "none" for a clipboard without a picture (a text next to it does not matter), "refused" or nothing for a failed read, else the choice of a drop. */
export function pictureOf(read: ClipboardRead): DropChoice | "none" | "refused" | undefined {
  if ("failed" in read) return read.failed === "refused" ? "refused" : undefined;
  return read.files.length === 0 ? "none" : decideDrop(read.files, []);
}

/**
 * Ctrl+V on Windows and Linux, Cmd+V on a Mac: exactly one of the two keys, not Alt (Shift is "paste as plain text" and counts). The letter is `key`, or the
 * physical key `KeyV` where the layout's letter is not a Latin one (Ctrl+М on a Russian layout).
 */
export const isPasteKey = (e: {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean =>
  e.ctrlKey !== e.metaKey &&
  !e.altKey &&
  (e.key.toLowerCase() === "v" || (e.code === "KeyV" && !/^[a-z]$/i.test(e.key)));

/** What a Ctrl+V whose paste event never came makes of the clipboard it read: a text first (as `pasteKind` does for a mixed clipboard), else a picture taken like a dropped file. */
export function keyPasteOf(read: ClipboardRead): { text: string } | { choice: DropChoice } | undefined {
  if ("failed" in read) return undefined;
  if (read.text.trim() !== "") return { text: read.text };
  return read.files.length > 0 ? { choice: decideDrop(read.files, []) } : undefined;
}
