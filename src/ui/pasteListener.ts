// The listeners of the paste on the import step of the receipts (issues #504, #548): Ctrl/Cmd+V on the page, the focus a click gives the page, and the read of the
// clipboard by the key where no paste event follows it. What a paste is, is src/receiptPaste.ts; the hook and the phone's control are src/ui/receiptPasteArea.tsx.
import type { DropChoice } from "../receiptDrop";
import {
  decidePaste,
  isPasteKey,
  keyPasteOf,
  pasteIsMine,
  pasteKind,
  pastedText,
  readClipboard,
  type PasteData,
  type PasteWhere,
} from "../receiptPaste";
import { FOCUSABLE } from "./useFocusReturn";

/** The paste surface of a phone hands what it gets to the page; every other field keeps the text pasted into it. */
export const TARGET = "data-paste-target";

/** What the listeners hand a paste to (the page's current state). */
export interface PasteSink {
  busy: boolean;
  onChoice: (c: DropChoice) => void;
  onText: (text: string) => void;
}

/** A field that takes text: a paste into it that carries text stays the field's. The paste surface is no such field (it is an editable element). */
export const inField = (t: EventTarget | null) =>
  !!t && ((t as HTMLElement).tagName === "TEXTAREA" || (t as HTMLElement).tagName === "INPUT");

/** Whether the paste comes from the paste surface of a phone. */
const inTarget = (t: EventTarget | null) => !!(t as Element | null)?.closest?.(`[${TARGET}]`);

/** An element a click leaves to itself: whatever the keyboard reaches, a field, a button, a link, an editable. Other spots of the page give the page the focus. */
const KEEPS_FOCUS = `${FOCUSABLE}, button, select, summary, [contenteditable], [role=button]`;

/** How long a Ctrl+V waits for its paste event before the clipboard is read instead (the event comes within a frame or two where the platform raises it). */
const KEY_WAIT_MS = 150;
/** After the fallback gave its result, the paste event of that same key press that comes late is swallowed for this long (it would be taken twice). */
const LATE_PASTE_MS = 1500;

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
  // A dialog on top of the page (Obsidian's, or the plugin's own layer) takes the paste for itself (its field, or nothing): not the page's.
  if (box.ownerDocument.querySelector(".modal-container, .rz-fenster-grund")) return false;
  const leaf = box.closest(".workspace-leaf");
  if (leaf && !leaf.classList.contains("mod-active")) return false;
  return shown(box);
}

/** The page root can take the focus (`tabindex="-1"`) and is a region named by the page title; the returned function puts it back as it was. */
function markRoot(root: HTMLElement): () => void {
  const was = ["tabindex", "role", "aria-labelledby"].map((a) => [a, root.getAttribute(a)] as const);
  root.tabIndex = -1;
  root.setAttribute("role", "region");
  if (root.querySelector("#rz-titel")) root.setAttribute("aria-labelledby", "rz-titel");
  root.classList.add("rz-bon-seite-fokus");
  return () => {
    root.classList.remove("rz-bon-seite-fokus");
    for (const [a, v] of was) {
      if (v === null) root.removeAttribute(a);
      else root.setAttribute(a, v);
    }
  };
}

/**
 * Binds the paste to the page whose root is `root`, in the document the root is in now; returns the function that unbinds it.
 * - A pointerdown of a mouse outside the fields and buttons focuses the root, so that the paste event lands inside the page whatever was clicked last.
 * - The paste event of the document counts from inside the page, or from no field at all or an element around it while the page is the tab in front, never
 *   from an editor of another tab. A text outside a field opens the text field with it, a picture alone is taken like a dropped file.
 * - Where the platform raises no paste event for the key, the key press itself reads the clipboard after a short wait: on the visible page in front, outside
 *   the fields, not while a read is on its way or a dialog is open. Per key press: a paste event that comes meanwhile (even while the read runs) wins and the
 *   read's result is dropped; one that comes after the result was handed over is swallowed.
 */
export function bindPaste(root: HTMLElement, sink: { current: PasteSink }): () => void {
  const doc = root.ownerDocument;
  const undo = markRoot(root);
  let timer = 0;
  let gone = false;
  /** The key press whose paste event is awaited, and until when a late one is swallowed. */
  let press: { seen: boolean } | undefined;
  let swallowUntil = 0;
  const paste = (e: ClipboardEvent) => {
    window.clearTimeout(timer);
    if (Date.now() < swallowUntil) return void ((swallowUntil = 0), e.preventDefault());
    if (press) press.seen = true;
    if (sink.current.busy || !pasteIsMine(whereIs(root, e.target as Node | null), () => mine(root))) return;
    const dt = e.clipboardData as PasteData | null;
    const kind = pasteKind(dt, inField(e.target), inTarget(e.target));
    if (kind === "none") return;
    e.preventDefault();
    if (kind === "text") sink.current.onText(pastedText(dt));
    else sink.current.onChoice(decidePaste(dt));
  };
  const pointerdown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && !(e.target as Element | null)?.closest?.(KEEPS_FOCUS))
      root.focus({ preventScroll: true });
  };
  const fallback = async (wait: { seen: boolean }, key: KeyboardEvent) => {
    if (key.defaultPrevented || sink.current.busy || !mine(root)) return;
    const nav = (doc.defaultView ?? window).navigator;
    const got = keyPasteOf(await readClipboard(nav.clipboard, nav.permissions));
    if (gone || wait.seen || !got || sink.current.busy || !mine(root)) return;
    swallowUntil = Date.now() + LATE_PASTE_MS;
    if ("text" in got) sink.current.onText(got.text);
    else sink.current.onChoice(got.choice);
  };
  const keydown = (e: KeyboardEvent) => {
    window.clearTimeout(timer);
    if (!isPasteKey(e) || e.repeat || sink.current.busy) return;
    const t = e.target as HTMLElement | null;
    if (inField(t) || t?.isContentEditable || !mine(root) || !pasteIsMine(whereIs(root, t), () => true)) return;
    const wait = (press = { seen: false });
    timer = window.setTimeout(() => void fallback(wait, e), KEY_WAIT_MS);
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
    undo();
  };
}
