// A picture or a text pasted onto the import step of the receipts (desktop and phone, issue #504): the listener for Ctrl/Cmd+V, and the button "Paste picture"
// for where the platform lets a page read the clipboard. What a paste is and the messages are src/receiptPaste.ts; a file is handled like a dropped one.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { DropChoice } from "../receiptDrop";
import { clipboardPicture, decidePaste, pasteKind, pastedText, type PasteData } from "../receiptPaste";
import { Icon } from "./icons";

/** A field that takes text: a paste into it that carries text stays the field's. */
const inField = (t: EventTarget | null) =>
  !!t && ((t as HTMLElement).tagName === "TEXTAREA" || (t as HTMLElement).tagName === "INPUT");

/** Whether the element can be seen: no ancestor with `display: none` or `visibility: hidden` (a tab of Obsidian that is not on top is hidden so). */
function shown(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView;
  for (let n: HTMLElement | null = el; n && view; n = n.parentElement) {
    const css = view.getComputedStyle(n);
    if (css.display === "none" || css.visibility === "hidden") return false;
  }
  return true;
}

/**
 * Whether a paste that no field got (its target is the page body) is this page's: only when the page's tab is the one in front. Obsidian marks it
 * `mod-active`, and where the page has no tab around it (the preview) it counts when it is visible.
 */
function mine(box: HTMLElement): boolean {
  const leaf = box.closest(".workspace-leaf");
  if (leaf && !leaf.classList.contains("mod-active")) return false;
  return shown(box);
}

/**
 * Ctrl/Cmd+V on the page: the paste event of the page's document, when it comes from inside the page, or from no field at all while the page is the tab in front
 * (never from an editor of another tab: that one is not ours). A text outside a field opens the text field with it; a picture alone is taken like a dropped file
 * (one file; more than one, or none that is a receipt file, gives the message of the drop). Nothing is done while a read is on its way.
 */
export function usePaste(
  box: RefObject<HTMLElement>,
  busy: boolean,
  onChoice: (c: DropChoice) => void,
  onText: (text: string) => void,
) {
  const latest = useRef({ busy, onChoice, onText });
  latest.current = { busy, onChoice, onText };
  useEffect(() => {
    const doc = box.current?.ownerDocument;
    if (!doc) return;
    const paste = (e: ClipboardEvent) => {
      const el = box.current;
      const t = e.target as Node | null;
      const inside = !!t && !!el?.contains(t);
      const bare = !t || t === doc.body || t === doc.documentElement;
      if (!el || latest.current.busy || !(inside || (bare && mine(el)))) return;
      const dt = e.clipboardData as PasteData | null;
      const kind = pasteKind(dt, inField(e.target));
      if (kind === "none") return;
      e.preventDefault();
      if (kind === "text") latest.current.onText(pastedText(dt));
      else latest.current.onChoice(decidePaste(dt));
    };
    doc.addEventListener("paste", paste, true);
    return () => doc.removeEventListener("paste", paste, true);
  }, []);
}

/** Once the platform said no, the button is not offered again until Obsidian restarts (the message was said once). */
let refused = false;
/** For tests: the session starts anew. */
export const forgetRefusal = () => {
  refused = false;
};

/**
 * The button for a phone, where there is no Ctrl+V: reads the clipboard on the tap, and is busy meanwhile (a second tap waits). The clipboard is the one of the
 * window the page is in. Where the platform says no, the message says what to do instead and the button goes away.
 */
export function PastePictureButton(p: { busy: boolean; onChoice: (c: DropChoice) => void }) {
  const [waiting, setWaiting] = useState(false);
  const [gone, setGone] = useState(refused);
  const button = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  if (gone) return null;
  const tap = async () => {
    const nav = (button.current?.ownerDocument.defaultView ?? window).navigator;
    setWaiting(true);
    const choice = await clipboardPicture(nav.clipboard, nav.permissions);
    // A page that is gone (a review opened meanwhile) takes nothing from a late answer.
    if (!alive.current) return;
    setWaiting(false);
    if ("blocked" in choice && choice.blocked) {
      refused = true;
      setGone(true);
    }
    p.onChoice(choice);
  };
  return (
    <button ref={button} type="button" class="rz-knopf" disabled={p.busy || waiting} onClick={() => void tap()}>
      <Icon n="bild" large={16} />
      {tr("receiptsPastePicture")}
    </button>
  );
}
