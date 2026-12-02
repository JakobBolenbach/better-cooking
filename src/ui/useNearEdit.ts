// The edits the stops list and the map make on the Stores note (issue #330): one at a time, and what did not write is said, not swallowed
// (the note changed through a sync, the write failed, the chain row is there already) in a visible alert; a write goes to the live region of the page.
// Part of the UI from src/ui/nearSection.tsx (Preact).
import { useRef, useState } from "preact/hooks";
import type { Key } from "../i18n";
import { editSays } from "../nearView";
import type { StoresEdit } from "../storesEdit";
import type { StoresResult } from "./storesUi";

export function useNearEdit(onEdit: (edit: StoresEdit) => Promise<StoresResult>, announce: (text: string) => void) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Key | null>(null);
  /** Counts the edits that did not write: the same message twice in a row is a new message for the screen reader. */
  const [times, setTimes] = useState(0);
  const going = useRef(false);
  /** Runs one edit; a second call while one is on does nothing (the buttons stay in place and keep their focus). `ok` is announced when it wrote. */
  const run = async (edit: StoresEdit, ok: string): Promise<void> => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    try {
      const r = await onEdit(edit);
      const key = editSays(r);
      setSaid(key ?? null);
      // The visible message is an alert and is announced by itself; only a write is announced here.
      if (key) setTimes((n) => n + 1);
      else if (r === "written") announce(ok);
    } finally {
      going.current = false;
      setBusy(false);
    }
  };
  return { busy, said, times, run, clear: () => setSaid(null) };
}
export type NearEdit = ReturnType<typeof useNearEdit>;
