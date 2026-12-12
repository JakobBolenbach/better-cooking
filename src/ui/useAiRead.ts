// The click on "Read with my AI" for a receipt that is not the first thing on the page (the run of several receipts and the offer in a review, issue #551): one
// request at a time (a ref, so that a second click before the page shows "busy" does nothing), a failure keeps the offer and says why, and the host hears
// when a request is on its way, so that it locks what would leave the receipt meanwhile. Without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { AiSource, ReadOutcome, ReceiptDraft } from "../receiptsService";

export function useAiRead(
  read: (source: AiSource, aiId: string | undefined) => Promise<ReadOutcome>,
  onBusy?: (busy: boolean) => void,
) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const going = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const set = (b: boolean) => {
    onBusy?.(b);
    if (alive.current) setBusy(b);
  };
  /** One request for `source` with the AI chosen at the click; the draft goes to `onDraft` (a failure is the message, no second try). */
  const run = async (source: AiSource, aiId: string | undefined, onDraft: (d: ReceiptDraft) => void) => {
    if (going.current) return;
    going.current = true;
    set(true);
    setMessage("");
    try {
      const out = await read(source, aiId);
      going.current = false;
      set(false);
      if (out.ok) onDraft(out.draft);
      else if (alive.current) setMessage(out.message);
    } catch {
      going.current = false;
      set(false);
      if (alive.current) setMessage(tr("receiptsErrRead"));
    }
  };
  return { busy, message, run };
}
