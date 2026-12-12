// The read path of the import step of the receipts (issues #495, #503, #537): what a picked, dropped or pasted source becomes (a draft, or a message and maybe the offer
// of the own AI), the click on "Read with my AI", and the files handed over from the purchase history. One file is read here; several leave for the queue (`onBatch`, issue #551). Part of src/ui/receiptsPage.tsx.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { numberPasted } from "../receiptBatch";
import type { AiSource, ReadOutcome, ReceiptDraft } from "../receiptsService";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

export function useImportRead(
  api: ReceiptsApi,
  onDraft: (d: ReceiptDraft) => void,
  /** The files dropped on the purchase history, once; handled like a drop on this step. */
  takeDropped?: () => PickedFile[] | undefined,
  /** Two or more files chosen, dropped or pasted: the queue takes them. */
  onBatch?: (files: PickedFile[]) => void,
) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  /** What the AI route would read, from the file just handled; set only when the file could not be read without the AI. */
  const [pending, setPending] = useState<AiSource | undefined>();
  /** One read at a time, also between two events before the page shows that it is busy (a key held down repeats a paste). */
  const going = useRef(false);
  /** What was said about the chosen file that the AI could read when that is no error ("no reader of our own"): calm text under its card, not a warning. */
  const [note, setNote] = useState("");
  /** Whether the chosen file was pasted: the card says "Pasted picture" for one without a name of its own. `next` is the one being read, set when its read ends. */
  const [pasted, setPasted] = useState(false);
  const next = useRef(false);
  const run = async (read: () => Promise<ReadOutcome | undefined>) => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    try {
      const out = await read();
      // A cancelled pick (nothing read) leaves what was chosen as it is; a new file replaces it, a failed one keeps it with its message.
      if (out) {
        setMessage("");
        setNote("");
      }
      if (out?.ok) onDraft(out.draft);
      else if (out?.aiSource) {
        setPending(out.aiSource);
        setPasted(next.current);
        if (out.quiet) setNote(out.message);
        else setMessage(out.message);
      } else if (out) setMessage(out.message);
    } catch {
      // A read that fails for a reason of its own (not a message) must not leave the page on "Reading".
      setMessage(tr("receiptsErrRead"));
    } finally {
      going.current = false;
      setBusy(false);
    }
  };
  /** A file that cannot be read (a folder, a file deleted or locked since it was chosen or dragged) is a message, not an error. */
  const readPicked = async (picked: PickedFile, fromPaste = false): Promise<ReadOutcome> => {
    next.current = fromPaste;
    try {
      return await api.readFile(picked);
    } catch {
      return { ok: false, message: tr("receiptsErrRead") };
    }
  };
  /** The one way a picked file is handled (the vault, the device and a drop): see ReceiptsApi.readFile. */
  const openFile = (picked: PickedFile, fromPaste = false) => run(() => readPicked(picked, fromPaste));
  /** The files the user gave: one is handled like before, several start the queue (nothing is read here). */
  const openFiles = (files: PickedFile[], fromPaste = false) => {
    if (files.length > 1 && onBatch) onBatch(fromPaste ? numberPasted(files, tr("receiptsChosenPasted")) : files);
    else if (files.length > 0) void openFile(files[0], fromPaste);
  };
  /** The click on "Read with my AI": one request, and a failure keeps the offer so that the user can decide to try again. */
  const readWithAi = async (source: AiSource, aiId: string | undefined) => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    setMessage("");
    try {
      const out = await api.readWithAi(source, aiId);
      if (out.ok) onDraft(out.draft);
      else setMessage(out.message);
    } catch {
      setMessage(tr("receiptsErrRead"));
    } finally {
      going.current = false;
      setBusy(false);
    }
  };
  /** "Remove" on the card of the chosen file: the choice and what was said about it go, the drop zone is back. */
  const clear = () => {
    setPending(undefined);
    setMessage("");
    setNote("");
  };
  const refuse = (m: string) => {
    setMessage(m);
  };
  useEffect(() => {
    const dropped = takeDropped?.();
    if (dropped) openFiles(dropped);
  }, []);
  return { busy, message, note, pending, pasted, clear, run, readPicked, openFile, openFiles, readWithAi, refuse };
}
