// The edits the stops list and the map make on the Stores note (issue #330): one at a time, and what did not write is said, not swallowed
// (the note changed through a sync, the write failed, the chain row is there already). The live region of the page gets the same words.
// Part of the UI from src/ui/nearSection.tsx (Preact).
import { useRef, useState } from "preact/hooks";
import { tr, type Key } from "../i18n";
import { editSays } from "../nearView";
import type { StoresEdit } from "../storesEdit";
import type { StoresResult } from "./storesUi";

export function useNearEdit(onEdit: (edit: StoresEdit) => Promise<StoresResult>, announce: (text: string) => void) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Key | null>(null);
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
      if (key) announce(tr(key));
      else if (r === "written") announce(ok);
    } finally {
      going.current = false;
      setBusy(false);
    }
  };
  return { busy, said, run };
}
export type NearEdit = ReturnType<typeof useNearEdit>;
