// A picture or a text pasted onto the import step of the receipts (desktop and phone, issues #504, #548): the listener for Ctrl/Cmd+V with its focus and key
// fallback, and the button "Paste picture" of a phone. What a paste is are src/receiptPaste.ts; a file is handled like a dropped one.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { DropChoice } from "../receiptDrop";
import {
  decidePaste,
  isPasteKey,
  keyPasteOf,
  pasteIsMine,
  pasteKind,
  pastedText,
  pictureOf,
  readClipboard,
  type PasteData,
  type PasteWhere,
} from "../receiptPaste";
import { Icon } from "./icons";

/** The paste surface of a phone (below) hands what it gets to the page; every other field keeps the text pasted into it. */
const TARGET = "data-paste-target";

/** A field that takes text: a paste into it that carries text stays the field's. The paste surface is no such field (it is an editable element). */
const inField = (t: EventTarget | null) =>
  !!t && ((t as HTMLElement).tagName === "TEXTAREA" || (t as HTMLElement).tagName === "INPUT");

/** Whether the paste comes from the paste surface of a phone. */
const inTarget = (t: EventTarget | null) => !!(t as Element | null)?.closest?.(`[${TARGET}]`);

/** Whether the element can be seen: no ancestor with `display: none` or `visibility: hidden` (a tab of Obsidian that is not on top is hidden so). */
function shown(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView;
  for (let n: HTMLElement | null = el; n && view; n = n.parentElement) {
    const css = view.getComputedStyle(n);
    if (css.display === "none" || css.visibility === "hidden") return false;
  }
  return true;
}

/** Where the target of a paste is, seen from the page's box. */
function whereIs(box: HTMLElement, t: Node | null): PasteWhere {
  const doc = box.ownerDocument;
  if (!t || t === doc.body || t === doc.documentElement) return "bare";
  if (box.contains(t)) return "inside";
  return t.contains(box) ? "around" : "elsewhere";
}

/**
 * Whether the page's tab is the one in front: Obsidian marks it `mod-active`, and where the page has no tab around it (the preview) it counts when it is
 * visible. A paste that no field got (the page body, or the tab or view Obsidian focuses after a click on the page) is this page's only then.
 */
function mine(box: HTMLElement): boolean {
  // A dialog on top of the page takes the paste for itself (its field, or nothing): not the page's.
  if (box.ownerDocument.querySelector(".modal-container")) return false;
  const leaf = box.closest(".workspace-leaf");
  if (leaf && !leaf.classList.contains("mod-active")) return false;
  return shown(box);
}

/** An element a click leaves to itself: a field, a button, a link, a dialog's editable, or anything the keyboard reaches. Other spots of the page give the page the focus. */
const KEEPS_FOCUS =
  "input, textarea, select, button, a[href], summary, [contenteditable], [role=button], [tabindex]:not([tabindex='-1'])";

/** How long a Ctrl+V waits for its paste event before the clipboard is read instead (the event comes within a frame or two where the platform raises it). */
const KEY_WAIT_MS = 150;

/**
 * Ctrl/Cmd+V on the page. The page's root (the element around the import step) takes the focus on a click outside the fields and buttons (`tabindex="-1"`, no
 * scrolling, no outline), so that the paste event lands inside the page whatever was clicked last. The paste event of the page's document counts when it comes
 * from inside the page, or from no field at all or an element around the page while the page is the tab in front (never from an editor of another tab). A text
 * outside a field opens the text field with it; a picture alone is taken like a dropped file. Where the platform raises no paste event for the key (#548), the key
 * press itself reads the clipboard after a short wait: on the visible page in front, outside the fields, not while a read is on its way or a dialog is open.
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
    const root = box.current?.parentElement ?? box.current;
    const doc = root?.ownerDocument;
    if (!root || !doc) return;
    const had = root.getAttribute("tabindex");
    root.tabIndex = -1;
    root.classList.add("rz-bon-seite-fokus");
    let timer = 0;
    let gone = false;
    const paste = (e: ClipboardEvent) => {
      window.clearTimeout(timer);
      if (latest.current.busy) return;
      if (!pasteIsMine(whereIs(root, e.target as Node | null), () => mine(root))) return;
      const dt = e.clipboardData as PasteData | null;
      const kind = pasteKind(dt, inField(e.target), inTarget(e.target));
      if (kind === "none") return;
      e.preventDefault();
      if (kind === "text") latest.current.onText(pastedText(dt));
      else latest.current.onChoice(decidePaste(dt));
    };
    const pointerdown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(KEEPS_FOCUS)) root.focus({ preventScroll: true });
    };
    const fallback = async () => {
      const nav = (doc.defaultView ?? window).navigator;
      const got = keyPasteOf(await readClipboard(nav.clipboard));
      if (gone || !got || latest.current.busy || !mine(root)) return;
      if ("text" in got) latest.current.onText(got.text);
      else latest.current.onChoice(got.choice);
    };
    const keydown = (e: KeyboardEvent) => {
      window.clearTimeout(timer);
      if (!isPasteKey(e) || e.repeat || latest.current.busy || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (inField(t) || t?.isContentEditable || !mine(root) || !pasteIsMine(whereIs(root, t), () => true)) return;
      timer = window.setTimeout(() => void fallback(), KEY_WAIT_MS);
    };
    doc.addEventListener("paste", paste, true);
    doc.addEventListener("keydown", keydown, true);
    root.addEventListener("pointerdown", pointerdown, true);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      doc.removeEventListener("paste", paste, true);
      doc.removeEventListener("keydown", keydown, true);
      root.removeEventListener("pointerdown", pointerdown, true);
      root.classList.remove("rz-bon-seite-fokus");
      if (had === null) root.removeAttribute("tabindex");
      else root.setAttribute("tabindex", had);
    };
  }, []);
}

/**
 * The same control where the page cannot read the clipboard at all (no `clipboard.read`): looks like the button and is an editable element that stays empty (iOS
 * offers "Paste" with a picture only in editable content), without a keyboard (`inputmode="none"`). A tap opens the system's paste menu; what is pasted is taken by
 * the paste listener (a picture like a dropped file, a text into the text field), and whatever lands in the element anyway is removed.
 */
function PasteSurface() {
  return (
    <div
      class="rz-knopf rz-bon-einfuegen"
      role="textbox"
      {...{ [TARGET]: "", "data-label": tr("receiptsPastePicture"), contenteditable: "true", inputmode: "none" }}
      aria-label={tr("receiptsPastePicture")}
      onInput={(e) => ((e.target as HTMLElement).textContent = "")}
    />
  );
}

/**
 * The one control of a phone, where there is no Ctrl+V: reads the clipboard on the tap, and is busy meanwhile (a second tap waits). The clipboard is the one of
 * the window the page is in. A read that is dismissed or refused does nothing visible; a clipboard without a picture calls `onNone(true)` (the page says so
 * quietly). Where the platform has no `clipboard.read`, the control is the paste surface instead.
 */
export function PastePictureButton(p: {
  busy: boolean;
  onChoice: (c: DropChoice) => void;
  onNone: (none: boolean) => void;
}) {
  const [waiting, setWaiting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  if (typeof navigator.clipboard?.read !== "function") return <PasteSurface />;
  const tap = async () => {
    const nav = (button.current?.ownerDocument.defaultView ?? window).navigator;
    setWaiting(true);
    p.onNone(false);
    const got = pictureOf(await readClipboard(nav.clipboard));
    // A page that is gone (a review opened meanwhile) takes nothing from a late answer.
    if (!alive.current) return;
    setWaiting(false);
    if (got === "none") p.onNone(true);
    else if (got) p.onChoice(got);
  };
  return (
    <button ref={button} type="button" class="rz-knopf" disabled={p.busy || waiting} onClick={() => void tap()}>
      <Icon n="bild" large={16} />
      {tr("receiptsPastePicture")}
    </button>
  );
}
