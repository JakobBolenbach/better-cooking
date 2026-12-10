// A picture or a text pasted onto the import step of the receipts (desktop and phone, issues #504, #548): the hook that binds the listeners of
// src/ui/pasteListener.ts to the page, and the one control of a phone, the button "Paste picture". What a paste is are src/receiptPaste.ts; a file is handled like a dropped one.
import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import type { DropChoice } from "../receiptDrop";
import { pictureOf, readClipboard } from "../receiptPaste";
import { Icon } from "./icons";
import { bindPaste, TARGET, type PasteSink } from "./pasteListener";

/**
 * Ctrl/Cmd+V on the page (see `bindPaste`): the page root is the element around the import step. The listeners are bound to the document the page is in
 * now, and again when a render finds it in another (moved to a popout window).
 */
export function usePaste(
  box: RefObject<HTMLElement>,
  busy: boolean,
  onChoice: (c: DropChoice) => void,
  onText: (text: string) => void,
) {
  const latest = useRef<PasteSink>({ busy, onChoice, onText });
  latest.current = { busy, onChoice, onText };
  const bound = useRef<{ root: HTMLElement; doc: Document; off: () => void }>();
  // After every render: bound to the page's root in the document it is in now (not again while neither changed, the state of a key press lives in the binding).
  useEffect(() => {
    const root = box.current?.parentElement ?? box.current;
    if (bound.current && bound.current.root === root && bound.current.doc === root?.ownerDocument) return;
    bound.current?.off();
    bound.current = root ? { root, doc: root.ownerDocument, off: bindPaste(root, latest) } : undefined;
  });
  useEffect(() => () => bound.current?.off(), []);
}

/** Once the platform refused the read without any dialog (Android may), the control is the paste surface until Obsidian restarts. */
let refused = false;
/** For tests: the session starts anew. */
export const forgetRefusal = () => {
  refused = false;
};

/**
 * The same control where the page cannot read the clipboard (no `clipboard.read`, or a platform that refused): looks like the button and is an editable element
 * that stays empty (iOS offers "Paste" with a picture only in editable content), without a keyboard (`inputmode="none"`). A tap opens the system's paste menu;
 * what is pasted is taken by the paste listener (a picture like a dropped file, a text into the text field), and whatever lands in the element anyway is removed.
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
 * the window the page is in. A read the user dismissed (the system's paste bubble) does nothing visible; a clipboard without a picture calls `onNone(true)`
 * (the page says so quietly); a read the platform refused without a dialog, or no `clipboard.read` at all, turns the control into the paste surface.
 */
export function PastePictureButton(p: {
  busy: boolean;
  onChoice: (c: DropChoice) => void;
  onNone: (none: boolean) => void;
}) {
  const [waiting, setWaiting] = useState(false);
  const [surface, setSurface] = useState(refused);
  const button = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);
  const nav = () => (button.current?.ownerDocument.defaultView ?? window).navigator;
  useEffect(() => () => void (alive.current = false), []);
  useLayoutEffect(() => {
    if (typeof nav().clipboard?.read !== "function") setSurface(true);
  }, []);
  if (surface) return <PasteSurface />;
  const tap = async () => {
    const n = nav();
    setWaiting(true);
    p.onNone(false);
    const got = pictureOf(await readClipboard(n.clipboard, n.permissions));
    // A page that is gone (a review opened meanwhile) takes nothing from a late answer.
    if (!alive.current) return;
    setWaiting(false);
    if (got === "refused") {
      refused = true;
      setSurface(true);
    } else if (got === "none") p.onNone(true);
    else if (got) p.onChoice(got);
  };
  return (
    <button ref={button} type="button" class="rz-knopf" disabled={p.busy || waiting} onClick={() => void tap()}>
      <Icon n="bild" large={16} />
      {tr("receiptsPastePicture")}
    </button>
  );
}
