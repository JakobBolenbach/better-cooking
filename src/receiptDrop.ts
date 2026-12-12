// Receipt files dropped onto the import page (ADR 0014, issues #495, #551): what a drop carries, which files it is, and the message when it is none or no receipt file. Pure; the type by bytes and the size cap are decided by the one way a file is read, ReceiptsApi.readFile. Tested in tests/receiptDrop.test.ts.
import { tr } from "./i18n";
import { RECEIPT_EXTENSIONS } from "./receiptFile";
import type { PickedFile } from "./ui/receiptsUi";

/** The part of a File that is used (a File fits; so does a fake in a test). */
export interface DroppedFile {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

/** `files` is never empty: one file is read like before, several go through the queue of src/receiptBatch.ts. */
export type DropChoice = { ok: true; files: PickedFile[] } | { ok: false; message: string };

/** The one way a file the user gave becomes a picked file: its bytes are read only later, by the reader. */
export const pickedOf = (f: DroppedFile): PickedFile => ({ name: f.name, size: f.size, read: () => f.arrayBuffer() });

/** The part of a DataTransfer that is looked at before the drop: a drag from the file manager lists "Files" in its types. */
export function dragHasFiles(dt: { types?: ArrayLike<string> } | null | undefined): boolean {
  return !!dt?.types && Array.from(dt.types).includes("Files");
}

/**
 * What a drop is: the files of the system when it carries any, else the vault files of Obsidian's explorer, else nothing. Several files are all taken (the
 * number is capped by the page, `limitFiles`); a vault file that is no PDF or picture by its extension is left out before its bytes are read, and a drop of
 * such files alone is refused.
 */
export function decideDrop(files: ArrayLike<DroppedFile> | null | undefined, vault: PickedFile[]): DropChoice {
  const system = !!files?.length;
  const all = system ? Array.from(files, pickedOf) : vault;
  if (all.length === 0) return { ok: false, message: tr("receiptsDropNone") };
  const known = system
    ? all
    : all.filter((f) => RECEIPT_EXTENSIONS.includes(f.name.split(".").pop()?.toLowerCase() ?? ""));
  if (known.length === 0) return { ok: false, message: tr("receiptsErrType") };
  return { ok: true, files: known };
}

/** The one way a choice is acted on, for a drop and a paste: the files go on to be read, or the message is shown. */
export function applyChoice(
  c: DropChoice,
  onFiles: (f: PickedFile[]) => unknown,
  onMessage: (m: string) => void,
): void {
  if (c.ok) void onFiles(c.files);
  else onMessage(c.message);
}
