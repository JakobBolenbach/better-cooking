// The read path of the import step of the receipts (issues #495, #503, #537): what a picked, dropped or pasted source becomes (a draft, or a message and maybe the offer
// of the own AI), the click on "Read with my AI", and the files handed over from the purchase history. One file is read here; several leave for the queue (`onBatch`, issue #551). Part of src/ui/receiptsPage.tsx.
import { useEffect, useRef } from "preact/hooks";
import { tr } from "../i18n";
import { numberPasted } from "../receiptBatch";
import type { ReceiptSession } from "../receiptSession";
import type { AiSource, ReadOutcome, ReceiptDraft } from "../receiptsService";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { useSession } from "./useSession";

export function useImportRead(
  api: ReceiptsApi,
  /** What the step has chosen and is reading lives here (#601), so that a read on its way is still there when the page is shown again. */
  session: ReceiptSession,
  onDraft: (d: ReceiptDraft) => void,
  /** The files dropped on the purchase history, once; handled like a drop on this step. */
  dropped?: PickedFile[],
  /** Two or more files chosen, dropped or pasted: the queue takes them. */
  onBatch?: (files: PickedFile[]) => void,
) {
  const { busy, message, pending, note, pasted } = useSession(session, () => session.get().imp);
  const set = (part: Parameters<ReceiptSession["setImport"]>[0]) => session.setImport(part);
  /** Whether the chosen file was pasted: the card says "Pasted picture" for one without a name of its own. `next` is the one being read, set when its read ends. */
  const next = useRef(false);
  const run = async (read: () => Promise<ReadOutcome | undefined>) => {
    if (session.going) return;
    session.going = true;
    const token = session.readToken();
    set({ busy: true, ai: false });
    try {
      const out = await read();
      // The page went to another step meanwhile (a run, a review): the result is not shown there.
      if (!session.takes(token)) return;
      // A cancelled pick (nothing read) leaves what was chosen as it is; a new file replaces it, a failed one keeps it with its message.
      if (out) set({ message: "", note: "" });
      if (out?.ok) onDraft(out.draft);
      else if (out?.aiSource)
        set({
          pending: out.aiSource,
          pasted: next.current,
          ...(out.quiet ? { note: out.message } : { message: out.message }),
        });
      else if (out) set({ message: out.message });
    } catch {
      // A read that fails for a reason of its own (not a message) must not leave the page on "Reading".
      if (session.takes(token)) set({ message: tr("receiptsErrRead") });
    } finally {
      session.going = false;
      set({ busy: false, ai: false });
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
    // A read is on its way (a paid request may be): a run does not start beside it.
    if (files.length > 1 && onBatch && session.going) set({ message: tr("receiptsRunWait") });
    else if (files.length > 1 && onBatch) onBatch(fromPaste ? numberPasted(files, tr("receiptsChosenPasted")) : files);
    else if (files.length > 0) void openFile(files[0], fromPaste);
  };
  /** The click on "Read with my AI": one request, and a failure keeps the offer so that the user can decide to try again. */
  const readWithAi = async (source: AiSource, aiId: string | undefined) => {
    if (session.going) return;
    const gen = session.run.lock();
    if (gen === undefined) return;
    session.going = true;
    const token = session.readToken();
    set({ busy: true, ai: true, message: "" });
    try {
      const out = await api.readWithAi(source, aiId);
      if (!session.takes(token)) return;
      if (out.ok) onDraft(out.draft);
      else set({ message: out.message });
    } catch {
      if (session.takes(token)) set({ message: tr("receiptsErrRead") });
    } finally {
      session.going = false;
      session.run.unlock(gen);
      set({ busy: false, ai: false });
    }
  };
  /** "Remove" on the card of the chosen file: the choice and what was said about it go, the drop zone is back. */
  const clear = () => set({ pending: undefined, message: "", note: "" });
  const refuse = (m: string) => set({ message: m });
  useEffect(() => {
    if (dropped) openFiles(dropped);
  }, []);
  return { busy, message, note, pending, pasted, clear, run, readPicked, openFile, openFiles, readWithAi, refuse };
}
