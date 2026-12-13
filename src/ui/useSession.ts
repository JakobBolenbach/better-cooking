// Reads a value of the receipts session (src/receiptSession.ts) and shows the page again when it changes, also when the change comes from a request that was
// started before the page was last shown (issue #601). Part of the receipts page.
import { useEffect, useState } from "preact/hooks";
import { runHint, type ReceiptSession } from "../receiptSession";

/** `select` is read at every render, so that what the page shows is never behind what the session holds; a change of the session renders again if the value changed. */
export function useSession<T>(session: ReceiptSession, select: () => T): T {
  const [, setSeen] = useState<T>(select);
  useEffect(() => {
    const sync = () => setSeen(() => select());
    sync();
    return session.watch(sync);
  }, [session]);
  return select();
}

/** The quiet line about a run that goes on or waits (see `runHint`); the host shows it where the page is entered. */
export const useRunHint = (session: ReceiptSession) => useSession(session, () => runHint(session));
