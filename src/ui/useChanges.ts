// State of a dialog that reads something, shows the changes and then writes (or sends) on a click: shared by
// src/ui/refetchModal.tsx and src/ui/feedbackModal.tsx. A late answer after the dialog was closed is dropped, and
// only one action runs at a time (a second tap does nothing).
import { useEffect, useRef, useState } from "preact/hooks";
import { choiceCall, choosableParts, isMine, mergeChoice, nothingChosen } from "../changeView";
import type { Preview } from "../refetch";
import type { Part } from "../fingerprint";
import { errorText } from "../failedText";

export type Done = { ok: boolean; message?: string; stale?: boolean };

export function useChanges(p: { path: string; startLoading: boolean; onCancel: () => void; onCloseView: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(p.startLoading);
  const [acting, setActing] = useState(false);
  const [message, setMessage] = useState<string>();
  // The parts taken from the new reading: all that differ, except those known to be edited by hand (#176).
  const [chosen, setChosen] = useState<Part[]>([]);
  // What was offered and chosen last: a new reading keeps the choice for the parts it offers again (#176).
  const last = useRef<{ offered: Part[]; chosen: Part[]; mine: Part[] }>({ offered: [], chosen: [], mine: [] });
  const choose = (next: Part[]) => {
    last.current.chosen = next;
    setChosen(next);
  };
  const alive = useRef(true);
  const running = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      p.onCancel();
    };
  }, [p.path]);
  /** Reads with `load`; the result replaces the list. */
  const read = (load: () => Promise<Preview>) => {
    setPreview(null);
    setLoading(true);
    // A request that is refused or throws ends as a message, never as a dialog that reads for ever.
    void load()
      .catch((e: unknown): Preview => ({ ok: false, message: errorText(e) }))
      .then((r) => {
        if (!alive.current) return;
        setPreview(r);
        if (r.ok) {
          const next = mergeChoice(last.current, r);
          last.current = {
            offered: choosableParts(r),
            chosen: next,
            mine: choosableParts(r).filter((part) => isMine(r, part)),
          };
          setChosen(next);
        }
        setLoading(false);
      });
  };
  /** Forgets what was read (the list is locked until the next read). */
  const clear = () => {
    setPreview(null);
  };
  /** Runs one action (write, send, discard): closes on success, shows the message otherwise. `stale`: what to do if the note changed meanwhile. */
  const act = async (run: () => Promise<Done>, stale?: () => void) => {
    if (running.current) return;
    running.current = true;
    setActing(true);
    setMessage(undefined);
    try {
      const r = await run();
      if (!alive.current) return;
      if (r.ok) return p.onCloseView();
      setMessage(r.message);
      if (r.stale) stale?.();
    } finally {
      running.current = false;
      if (alive.current) setActing(false);
    }
  };
  const changes = preview?.ok ? preview.changes : [];
  return {
    preview,
    loading,
    acting,
    message,
    chosen,
    setChosen: choose,
    read,
    clear,
    act,
    changes,
    /** The two lists the write takes (`replace`, `skip`), worked out from the choice. */
    call: preview?.ok ? choiceCall(preview, chosen) : { replace: [] as Part[], skip: [] as Part[] },
    /** Nothing would be written: the button stays locked. */
    nothing: nothingChosen(changes, chosen),
  };
}
