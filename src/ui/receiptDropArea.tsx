// The drop area of the receipts pages (desktop, issues #495, #503): state and handlers for a file dragged onto the import step or the purchase history, the
// permanent zone of the import step and the overlay of the history. The decision what a drop carries is src/receiptDrop.ts.
import type { HTMLAttributes } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { Icon } from "./icons";
import { applyChoice, decideDrop, dragHasFiles } from "../receiptDrop";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

/** The text over the page while a file is dragged onto it, where there is no zone (not for screen readers: the buttons stay the way in). */
export function DropOverlay() {
  return (
    <div class="rz-bon-ablage" aria-hidden="true">
      <span>{tr("receiptsDropHere")}</span>
    </div>
  );
}

/**
 * The drop zone of the import step while no file is chosen (desktop only): says beforehand that a file can be dragged here, and lights up while one is over the page.
 * It is a button for the keyboard and the mouse: a click, Enter or Space open the choice from the device (not while a read is on its way), and it takes the
 * focus, so that Ctrl+V lands on the page.
 */
export function DropZone(p: { over: boolean; pasteKey: string; busy: boolean; onChoose: () => void }) {
  return (
    <div
      class={p.over ? "rz-bon-zone rz-bon-zone-an" : "rz-bon-zone"}
      role="button"
      tabIndex={0}
      aria-label={tr("receiptsZoneLabel")}
      aria-disabled={p.busy}
      onClick={(e) => {
        (e.currentTarget as HTMLElement).focus();
        if (!p.busy) p.onChoose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (!p.busy) p.onChoose();
      }}
    >
      <Icon n="herunter" large={22} />
      <span aria-hidden="true">{p.over ? tr("receiptsDropHere") : tr("receiptsDropZone", { key: p.pasteKey })}</span>
    </div>
  );
}

/**
 * Receipt files dragged onto the import step or the purchase history (desktop only, `drop` of the api): `over` is true while a file is over the page, and the drop is handled like picked files (one is read at once, several go through the queue of src/receiptBatch.ts).
 * Only a drag with a file is taken over, or one that started in this window with a vault file of Obsidian's explorer; so text dragged into the paste field, a
 * stale entry of the explorer, a drag with Alt or Shift held (Obsidian's own "open") and any drag while a read is on its way are left alone.
 * None or no receipt file: the message, and nothing is read.
 */
export function useDrop(
  on: ReceiptsApi["drop"],
  busy: boolean,
  onFiles: (f: PickedFile[]) => unknown,
  onMessage: (m: string) => void,
) {
  const [over, setOver] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  /** A drag over the page sends dragover again and again; when they stop without a leave or a drop (Escape, the window left), the sign goes out. */
  const quiet = useRef(0);
  const lit = () => {
    setOver(true);
    window.clearTimeout(quiet.current);
    quiet.current = window.setTimeout(() => setOver(false), 800);
  };
  const dark = () => {
    window.clearTimeout(quiet.current);
    setOver(false);
  };
  useEffect(() => () => window.clearTimeout(quiet.current), []);
  /** A drag started in this window and is not over: the vault drag of the explorer is only believed then. */
  const inWindow = useRef(false);
  useEffect(() => {
    const doc = box.current?.ownerDocument;
    if (!on || !doc) return;
    const start = () => (inWindow.current = true);
    // A drag that ends anywhere (a drop elsewhere, Escape) leaves nothing lit.
    const end = () => {
      inWindow.current = false;
      dark();
    };
    const dropped = () => dark();
    doc.addEventListener("dragstart", start, true);
    doc.addEventListener("dragend", end, true);
    doc.addEventListener("drop", dropped, true);
    return () => {
      doc.removeEventListener("dragstart", start, true);
      doc.removeEventListener("dragend", end, true);
      doc.removeEventListener("drop", dropped, true);
    };
  }, [on]);
  if (!on) return { over: false, ref: box, handlers: {} };
  const vault = () => (inWindow.current ? on.vaultFiles() : []);
  const mine = (e: DragEvent) =>
    !busy && !e.altKey && !e.shiftKey && !!e.dataTransfer && (dragHasFiles(e.dataTransfer) || vault().length > 0);
  const handlers: HTMLAttributes<HTMLDivElement> = {
    onDragEnter: (e) => {
      if (!mine(e)) return;
      e.preventDefault();
      lit();
    },
    onDragOver: (e) => {
      if (!mine(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      lit();
    },
    // Not a count of enters and leaves (a child removed in a drag would leave it stuck): lit until the drag leaves the page itself.
    onDragLeave: (e) => {
      if (!box.current?.contains(e.relatedTarget as Node | null)) dark();
    },
    onDrop: (e) => {
      if (!mine(e)) return;
      e.preventDefault();
      // A file of the system is ours; a vault file of Obsidian's explorer still goes on to Obsidian's own drop handling.
      if (e.dataTransfer?.files?.length) e.stopPropagation();
      dark();
      applyChoice(decideDrop(e.dataTransfer?.files, vault()), onFiles, onMessage);
    },
  };
  return { over, ref: box, handlers };
}
