// A picture pasted onto the import step of the receipts (desktop and phone, issue #504): the listener for Ctrl/Cmd+V, and the button "Paste picture" for where
// the platform lets a page read the clipboard. What a paste is and the messages are src/receiptPaste.ts; the file is handled like a dropped one.
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { tr } from "../i18n";
import type { DropChoice } from "../receiptDrop";
import { clipboardPicture, decidePaste, pasteIsFile, type PasteData } from "../receiptPaste";
import { Icon } from "./icons";

/** A field that takes text: a paste into it that carries text stays the field's. */
const inField = (t: EventTarget | null) =>
  !!t && ((t as HTMLElement).tagName === "TEXTAREA" || (t as HTMLElement).tagName === "INPUT");

/**
 * Ctrl/Cmd+V of a picture anywhere on the page: the paste event of the page's document, when it comes from inside the page or from no field at all (never
 * from an editor of another tab: that one is not ours). Text, and a paste while a read is on its way, are left alone. One file is taken like a dropped one;
 * more than one, or none that is a receipt file, gives the message of the drop.
 */
export function usePaste(box: RefObject<HTMLElement>, busy: boolean, onChoice: (c: DropChoice) => void) {
  const latest = useRef({ busy, onChoice });
  latest.current = { busy, onChoice };
  useEffect(() => {
    const doc = box.current?.ownerDocument;
    if (!doc) return;
    const paste = (e: ClipboardEvent) => {
      const t = e.target as Node | null;
      const ours = !!t && !!box.current?.contains(t);
      const bare = !t || t === doc.body || t === doc.documentElement;
      if (latest.current.busy || !(ours || bare)) return;
      const dt = e.clipboardData as PasteData | null;
      if (!pasteIsFile(dt, inField(e.target))) return;
      e.preventDefault();
      latest.current.onChoice(decidePaste(dt));
    };
    doc.addEventListener("paste", paste, true);
    return () => doc.removeEventListener("paste", paste, true);
  }, []);
}

/** The button for a phone, where there is no Ctrl+V: reads the clipboard on the tap; where that is not allowed the message says so. */
export function PastePictureButton(p: { busy: boolean; onChoice: (c: DropChoice) => void }) {
  return (
    <button
      type="button"
      class="rz-knopf"
      disabled={p.busy}
      onClick={() => void clipboardPicture(navigator.clipboard).then(p.onChoice)}
    >
      <Icon n="bild" large={16} />
      {tr("receiptsPastePicture")}
    </button>
  );
}
