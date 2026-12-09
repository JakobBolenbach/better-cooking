// A receipt file dropped onto the import page from the file manager (ADR 0014, issue #495): which one file a drop carries, and the message when it is none or
// more than one. Pure; what the file is (type, size) is decided by the one way a file is read, ReceiptsApi.readFile. Tested in tests/receiptDrop.test.ts.
import { tr } from "./i18n";
import type { PickedFile } from "./ui/receiptsUi";

/** The part of a File that is used (a File fits; so does a fake in a test). */
export interface DroppedFile {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

/** The part of a DataTransfer that is looked at before the drop: a drag from the file manager lists "Files" in its types. */
export function dragHasFiles(dt: { types?: ArrayLike<string> } | null | undefined): boolean {
  return !!dt?.types && Array.from(dt.types).includes("Files");
}

/** The one file of a drop, as a picked file (its bytes are read only later, by the reader); a message for no file or for more than one. */
export function pickDropped(
  files: ArrayLike<DroppedFile> | null | undefined,
): { ok: true; file: PickedFile } | { ok: false; message: string } {
  if (!files || files.length === 0) return { ok: false, message: tr("receiptsDropNone") };
  if (files.length > 1) return { ok: false, message: tr("receiptsDropMany") };
  const f = files[0];
  return { ok: true, file: { name: f.name, size: f.size, read: () => f.arrayBuffer() } };
}
