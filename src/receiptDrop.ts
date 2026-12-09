// A receipt file dropped onto the import page (ADR 0014, issue #495): what a drop carries, which one file it is, and the message when it is none, more than one
// or no receipt file. Pure; the type by bytes and the size cap are decided by the one way a file is read, ReceiptsApi.readFile. Tested in tests/receiptDrop.test.ts.
import { tr } from "./i18n";
import { RECEIPT_EXTENSIONS } from "./receiptFile";
import type { PickedFile } from "./ui/receiptsUi";

/** The part of a File that is used (a File fits; so does a fake in a test). */
export interface DroppedFile {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export type DropChoice = { ok: true; file: PickedFile } | { ok: false; message: string };

/** The one way a file the user gave becomes a picked file: its bytes are read only later, by the reader. */
export const pickedOf = (f: DroppedFile): PickedFile => ({ name: f.name, size: f.size, read: () => f.arrayBuffer() });

/** The part of a DataTransfer that is looked at before the drop: a drag from the file manager lists "Files" in its types. */
export function dragHasFiles(dt: { types?: ArrayLike<string> } | null | undefined): boolean {
  return !!dt?.types && Array.from(dt.types).includes("Files");
}

/**
 * What a drop is: the files of the system when it carries any, else the vault files of Obsidian's explorer, else nothing. One file is taken; none or more than
 * one gives a message and nothing is read; a vault file that is no PDF or picture by its extension is refused before its bytes are read.
 */
export function decideDrop(files: ArrayLike<DroppedFile> | null | undefined, vault: PickedFile[]): DropChoice {
  const all = files?.length ? Array.from(files, pickedOf) : vault;
  if (all.length === 0) return { ok: false, message: tr("receiptsDropNone") };
  if (all.length > 1) return { ok: false, message: tr("receiptsDropMany") };
  const file = all[0];
  if (!files?.length && !RECEIPT_EXTENSIONS.includes(file.name.split(".").pop()?.toLowerCase() ?? ""))
    return { ok: false, message: tr("receiptsErrType") };
  return { ok: true, file };
}

/** The one way a choice is acted on, for a drop and a paste: the file goes on to be read, or the message is shown. */
export function applyChoice(c: DropChoice, onFile: (f: PickedFile) => unknown, onMessage: (m: string) => void): void {
  if (c.ok) void onFile(c.file);
  else onMessage(c.message);
}
